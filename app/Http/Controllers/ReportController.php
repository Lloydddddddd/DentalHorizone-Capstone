<?php

namespace App\Http\Controllers;

use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ReportController extends Controller
{
    private const CLINIC_TZ = 'Asia/Manila';

    private const PERIODS = ['daily', 'weekly', 'monthly', 'yearly'];

    /**
     * Reports landing page. The active period is driven by the query string
     * so filters can be shared, bookmarked, and refreshed.
     */
    public function index(Request $request): Response
    {
        $period = $this->resolvePeriod($request);

        return Inertia::render('Reports/Index', [
            'report' => $this->buildReport($period),
        ]);
    }

    /**
     * Excel-compatible CSV export of the currently selected report.
     *
     * PDF output is produced from the page itself through the browser's
     * print-to-PDF dialog, so no extra packages are required.
     */
    public function export(Request $request): StreamedResponse
    {
        $period = $this->resolvePeriod($request);
        $report = $this->buildReport($period);

        $filename = sprintf(
            'dental-report-%s-%s.csv',
            $report['period']['key'],
            $report['period']['start']
        );

        return response()->streamDownload(function () use ($report) {
            $out = fopen('php://output', 'w');

            // UTF-8 BOM keeps the peso sign and en dashes intact in Excel.
            fwrite($out, "\xEF\xBB\xBF");

            $put = function (array $row) use ($out) {
                fputcsv($out, $row);
            };

            $money = fn ($value) => number_format((float) $value, 2, '.', '');

            $put(['Dental Horizone — Reports & Analytics']);
            $put(['Period', ucfirst($report['period']['key']), $report['period']['label']]);
            $put(['Range', $report['period']['start'], $report['period']['end']]);
            $put(['Generated', $report['generated_at']]);
            $put([]);

            $put(['APPOINTMENT REPORT']);
            $put(['Metric', 'Value']);
            $put(['Total appointments', $report['appointments']['total']]);
            $put(['Completed', $report['appointments']['completed']]);
            $put(['Pending', $report['appointments']['pending']]);
            $put(['Cancelled', $report['appointments']['cancelled']]);
            $put([]);

            $put(['FINANCIAL REPORT']);
            $put(['Metric', 'Value (PHP)']);
            $put(['Payments collected', $money($report['financial']['collected'])]);
            $put(['Total billed', $money($report['financial']['billed'])]);
            $put(['Outstanding balance (current)', $money($report['financial']['outstanding'])]);
            $put([]);

            $put(['Payments received in period']);
            $put(['Date', 'Patient', 'Bill', 'Method', 'Amount (PHP)']);
            foreach ($report['financial']['payments'] as $payment) {
                $put([
                    $payment['date'],
                    $payment['patient_name'],
                    '#'.str_pad((string) $payment['bill_id'], 4, '0', STR_PAD_LEFT),
                    ucfirst($payment['method'] ?: '—'),
                    $money($payment['amount']),
                ]);
            }
            $put([]);

            $put(['SERVICE REPORT']);
            $put(['Service', 'Times availed', 'Revenue (PHP)', 'Share of revenue']);
            foreach ($report['services']['rows'] as $service) {
                $put([
                    $service['name'],
                    $service['availed'],
                    $money($service['revenue']),
                    $service['share'].'%',
                ]);
            }
            $put([
                'Total',
                $report['services']['total_availed'],
                $money($report['services']['total_revenue']),
                '100%',
            ]);
            $put([]);

            $put(['PATIENT REPORT']);
            $put(['Metric', 'Value']);
            $put(['Total registered', $report['patients']['total_registered']]);
            $put(['New patients', $report['patients']['new']]);
            $put(['Returning patients', $report['patients']['returning']]);
            $put(['Active patients in period', $report['patients']['active']]);
            $put(['Registered in period', $report['patients']['registered_in_period']]);

            fclose($out);
        }, $filename, [
            'Content-Type' => 'text/csv; charset=UTF-8',
        ]);
    }

    /* ------------------------------------------------------------------ */
    /* Period handling                                                     */
    /* ------------------------------------------------------------------ */

    /**
     * Resolve the requested period into exact start/end boundaries plus the
     * anchors used by the previous/next controls.
     */
    private function resolvePeriod(Request $request): array
    {
        $key = strtolower((string) $request->query('period', 'monthly'));

        if (! in_array($key, self::PERIODS, true)) {
            $key = 'monthly';
        }

        $anchorRaw = $request->query('date');

        try {
            $anchor = $anchorRaw
                ? Carbon::parse($anchorRaw, self::CLINIC_TZ)
                : now(self::CLINIC_TZ);
        } catch (\Throwable $e) {
            $anchor = now(self::CLINIC_TZ);
        }

        $anchor = $anchor->copy()->startOfDay();

        switch ($key) {
            case 'daily':
                $start = $anchor->copy()->startOfDay();
                $end = $anchor->copy()->endOfDay();
                $previous = $start->copy()->subDay();
                $next = $start->copy()->addDay();
                $label = $start->format('F j, Y');
                break;

            case 'weekly':
                $start = $anchor->copy()->startOfWeek(Carbon::MONDAY);
                $end = $anchor->copy()->endOfWeek(Carbon::SUNDAY);
                $previous = $start->copy()->subWeek();
                $next = $start->copy()->addWeek();
                $label = $start->format('M j').' – '.$end->format('M j, Y');
                break;

            case 'yearly':
                $start = $anchor->copy()->startOfYear();
                $end = $anchor->copy()->endOfYear();
                $previous = $start->copy()->subYear();
                $next = $start->copy()->addYear();
                $label = $start->format('Y');
                break;

            case 'monthly':
            default:
                $start = $anchor->copy()->startOfMonth();
                $end = $anchor->copy()->endOfMonth();
                $previous = $start->copy()->subMonthNoOverflow();
                $next = $start->copy()->addMonthNoOverflow();
                $label = $start->format('F Y');
                break;
        }

        return [
            'key' => $key,
            'label' => $label,
            'anchor' => $anchor->toDateString(),
            'start' => $start->toDateString(),
            'end' => $end->toDateString(),
            'previous' => $previous->toDateString(),
            'next' => $next->toDateString(),
            'start_at' => $start->toDateTimeString(),
            'end_at' => $end->toDateTimeString(),
        ];
    }

    /* ------------------------------------------------------------------ */
    /* Aggregation                                                         */
    /* ------------------------------------------------------------------ */

    private function buildReport(array $period): array
    {
        $startAt = $period['start_at'];
        $endAt = $period['end_at'];

        /* ── Appointments ─────────────────────────────────────────────
         * Appointments are reported on their actual visit date. Follow-up
         * dates live on the same record and are not a second visit.
         */
        $statusRows = DB::table('appointments')
            ->selectRaw('LOWER(visit_status) as status, COUNT(*) as total')
            ->whereBetween('date_of_visit', [$startAt, $endAt])
            ->groupBy(DB::raw('LOWER(visit_status)'))
            ->pluck('total', 'status');

        $appointmentTotal = (int) $statusRows->sum();
        $completed = (int) ($statusRows['completed'] ?? 0);
        $cancelled = (int) ($statusRows['cancelled'] ?? 0);

        /* ── Financials ───────────────────────────────────────────────
         * Collected = payments dated inside the period. Billed = bills
         * issued inside the period. Both ignore voided (cancelled) bills.
         */
        $collected = (float) DB::table('payments')
            ->join('bills', 'payments.bill_id', '=', 'bills.id')
            ->whereBetween('payments.payment_date', [$startAt, $endAt])
            ->whereRaw("LOWER(bills.payment_status) <> 'cancelled'")
            ->sum('payments.amount');

        $billed = (float) DB::table('bills')
            ->whereBetween('billing_date', [$startAt, $endAt])
            ->whereRaw("LOWER(payment_status) <> 'cancelled'")
            ->sum('total_amount');

        $outstanding = (float) DB::table('bills')
            ->whereRaw("LOWER(payment_status) <> 'cancelled'")
            ->where('balance', '>', 0)
            ->sum('balance');

        $payments = DB::table('payments')
            ->join('bills', 'payments.bill_id', '=', 'bills.id')
            ->join('patients', 'bills.patient_id', '=', 'patients.id')
            ->whereBetween('payments.payment_date', [$startAt, $endAt])
            ->whereRaw("LOWER(bills.payment_status) <> 'cancelled'")
            ->select(
                'payments.id',
                'payments.payment_date',
                'payments.payment_method',
                'payments.amount',
                'bills.id as bill_id',
                'patients.patient_name'
            )
            ->orderByDesc('payments.payment_date')
            ->get()
            ->map(fn ($payment) => [
                'id' => $payment->id,
                'bill_id' => $payment->bill_id,
                'patient_name' => $payment->patient_name,
                'method' => $payment->payment_method,
                'amount' => (float) $payment->amount,
                'date' => Carbon::parse($payment->payment_date)->format('M j, Y'),
                'date_time' => $payment->payment_date,
            ])
            ->values();

        /* ── Services ─────────────────────────────────────────────────
         * Count base service lines for "availed" and include extra charges
         * in revenue so service revenue reconciles with the bill totals.
         */
        $serviceRows = DB::table('bill_items')
            ->join('bills', 'bill_items.bill_id', '=', 'bills.id')
            ->join('services', 'bill_items.service_id', '=', 'services.id')
            ->whereBetween('bills.billing_date', [$startAt, $endAt])
            ->whereRaw("LOWER(bills.payment_status) <> 'cancelled'")
            ->selectRaw(
                "services.id as id,
                 services.name as name,
                 SUM(CASE
                        WHEN bill_items.description IS NULL
                             OR TRIM(bill_items.description) = ''
                        THEN bill_items.quantity
                        ELSE 0
                     END) as availed,
                 SUM(bill_items.subtotal) as revenue"
            )
            ->groupBy('services.id', 'services.name')
            ->orderByDesc('revenue')
            ->get();

        $totalServiceRevenue = (float) $serviceRows->sum('revenue');
        $totalAvailed = (int) $serviceRows->sum('availed');

        $serviceRows = $serviceRows->map(function ($row) use ($totalServiceRevenue) {
            $revenue = (float) $row->revenue;

            return [
                'id' => $row->id,
                'name' => $row->name,
                'availed' => (int) $row->availed,
                'revenue' => $revenue,
                'share' => $totalServiceRevenue > 0
                    ? round(($revenue / $totalServiceRevenue) * 100, 1)
                    : 0,
            ];
        })->values();

        $availedRows = $serviceRows->where('availed', '>', 0)->values();
        $mostAvailed = $availedRows->sortByDesc('availed')->first();
        $leastAvailed = $availedRows->sortBy('availed')->first();

        /* ── Patients ─────────────────────────────────────────────────
         * New = first-ever visit falls inside the period. Returning = the
         * patient has a visit inside the period and at least one before it.
         */
        $newPatients = DB::table('appointments as a')
            ->whereBetween('a.date_of_visit', [$startAt, $endAt])
            ->whereRaw("LOWER(a.visit_status) <> 'cancelled'")
            ->whereNotExists(function ($query) use ($startAt) {
                $query->select(DB::raw(1))
                    ->from('appointments as b')
                    ->whereColumn('b.patient_id', 'a.patient_id')
                    ->where('b.date_of_visit', '<', $startAt)
                    ->whereRaw("LOWER(b.visit_status) <> 'cancelled'");
            })
            ->distinct()
            ->count('a.patient_id');

        $returningPatients = DB::table('appointments as a')
            ->whereBetween('a.date_of_visit', [$startAt, $endAt])
            ->whereRaw("LOWER(a.visit_status) <> 'cancelled'")
            ->whereExists(function ($query) use ($startAt) {
                $query->select(DB::raw(1))
                    ->from('appointments as b')
                    ->whereColumn('b.patient_id', 'a.patient_id')
                    ->where('b.date_of_visit', '<', $startAt)
                    ->whereRaw("LOWER(b.visit_status) <> 'cancelled'");
            })
            ->distinct()
            ->count('a.patient_id');

        $activePatients = DB::table('appointments')
            ->whereBetween('date_of_visit', [$startAt, $endAt])
            ->whereRaw("LOWER(visit_status) <> 'cancelled'")
            ->distinct()
            ->count('patient_id');

        return [
            'period' => [
                'key' => $period['key'],
                'label' => $period['label'],
                'anchor' => $period['anchor'],
                'start' => $period['start'],
                'end' => $period['end'],
                'previous' => $period['previous'],
                'next' => $period['next'],
            ],
            'generated_at' => now(self::CLINIC_TZ)->format('M j, Y g:i A'),
            'appointments' => [
                'total' => $appointmentTotal,
                'completed' => $completed,
                'pending' => max(0, $appointmentTotal - $completed - $cancelled),
                'cancelled' => $cancelled,
            ],
            'financial' => [
                'collected' => $collected,
                'billed' => $billed,
                'outstanding' => $outstanding,
                'payments' => $payments,
            ],
            'services' => [
                'rows' => $serviceRows,
                'total_revenue' => $totalServiceRevenue,
                'total_availed' => $totalAvailed,
                'most' => $mostAvailed,
                'least' => $leastAvailed,
            ],
            'patients' => [
                'total_registered' => DB::table('patients')->count(),
                'new' => $newPatients,
                'returning' => $returningPatients,
                'active' => $activePatients,
                'registered_in_period' => DB::table('patients')
                    ->whereBetween('created_at', [$startAt, $endAt])
                    ->count(),
            ],
        ];
    }
}
