<?php

namespace App\Http\Controllers;

use App\Models\AuditLog;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AuditLogController extends Controller
{
    private const PER_PAGE = 25;

    /**
     * Admin-only read-only audit trail.
     */
    public function index(Request $request): Response
    {
        $this->authorizeAccess();

        $filters = $this->filters($request);
        $logs = $this->filteredQuery($filters)
            ->with('user')
            ->orderByDesc('timestamp')
            ->orderByDesc('id')
            ->paginate(self::PER_PAGE)
            ->withQueryString();

        $logs->through(fn (AuditLog $log) => $this->mapLog($log));

        return Inertia::render('AuditLogs/Index', [
            'logs' => $logs,
            'filters' => $filters,
            'actions' => AuditLog::query()
                ->select('action')
                ->distinct()
                ->orderBy('action')
                ->pluck('action'),
            'entities' => AuditLog::query()
                ->select('entity')
                ->distinct()
                ->orderBy('entity')
                ->pluck('entity'),
            'users' => User::query()
                ->select('id', 'name', 'email')
                ->orderBy('name')
                ->get(),
            'stats' => [
                'total' => AuditLog::count(),
                'today' => AuditLog::whereDate('timestamp', today())->count(),
                'week' => AuditLog::where('timestamp', '>=', now()->subDays(7))->count(),
                'users' => AuditLog::whereNotNull('user_id')->distinct()->count('user_id'),
            ],
        ]);
    }

    /**
     * CSV export of the filtered audit trail. PDF is produced from the page
     * with the browser's print dialog, so no packages are needed.
     */
    public function export(Request $request): StreamedResponse
    {
        $this->authorizeAccess();

        $filters = $this->filters($request);
        $logs = $this->filteredQuery($filters)
            ->with('user')
            ->orderByDesc('timestamp')
            ->orderByDesc('id')
            ->get();

        $filename = 'audit-logs-'.now()->format('Y-m-d').'.csv';

        return response()->streamDownload(function () use ($logs) {
            $out = fopen('php://output', 'w');

            // UTF-8 BOM keeps the peso sign readable in Excel.
            fwrite($out, "\xEF\xBB\xBF");

            fputcsv($out, [
                'Timestamp',
                'User',
                'Email',
                'Action',
                'Module',
                'Record ID',
                'Description',
            ]);

            foreach ($logs as $log) {
                fputcsv($out, [
                    $log->timestamp?->format('Y-m-d H:i:s'),
                    $log->user?->name ?? 'Public / System',
                    $log->user?->email ?? '',
                    $log->action,
                    $log->entity,
                    $log->entity_id,
                    $log->description,
                ]);
            }

            fclose($out);
        }, $filename, [
            'Content-Type' => 'text/csv; charset=UTF-8',
        ]);
    }

    private function authorizeAccess(): void
    {
        abort_unless((bool) auth()->user()?->is_admin, 403);
    }

    /**
     * @return array{q: string, action: string, entity: string, user_id: string, date_from: string, date_to: string}
     */
    private function filters(Request $request): array
    {
        $validated = $request->validate([
            'q' => ['nullable', 'string', 'max:100'],
            'action' => ['nullable', 'string', 'max:100'],
            'entity' => ['nullable', 'string', 'max:100'],
            'user_id' => ['nullable', 'integer', 'exists:users,id'],
            'date_from' => ['nullable', 'date'],
            'date_to' => ['nullable', 'date'],
        ]);

        return [
            'q' => trim((string) ($validated['q'] ?? '')),
            'action' => (string) ($validated['action'] ?? ''),
            'entity' => (string) ($validated['entity'] ?? ''),
            'user_id' => isset($validated['user_id']) ? (string) $validated['user_id'] : '',
            'date_from' => (string) ($validated['date_from'] ?? ''),
            'date_to' => (string) ($validated['date_to'] ?? ''),
        ];
    }

    private function filteredQuery(array $filters): Builder
    {
        $query = AuditLog::query();

        if ($filters['q'] !== '') {
            $search = $filters['q'];

            $query->where(function (Builder $inner) use ($search) {
                $inner->where('action', 'like', "%{$search}%")
                    ->orWhere('entity', 'like', "%{$search}%")
                    ->orWhere('description', 'like', "%{$search}%")
                    ->orWhere('entity_id', 'like', "%{$search}%")
                    ->orWhereHas('user', function (Builder $userQuery) use ($search) {
                        $userQuery->where('name', 'like', "%{$search}%")
                            ->orWhere('email', 'like', "%{$search}%");
                    });
            });
        }

        if ($filters['action'] !== '') {
            $query->where('action', $filters['action']);
        }

        if ($filters['entity'] !== '') {
            $query->where('entity', $filters['entity']);
        }

        if ($filters['user_id'] !== '') {
            $query->where('user_id', (int) $filters['user_id']);
        }

        if ($filters['date_from'] !== '') {
            $query->whereDate('timestamp', '>=', $filters['date_from']);
        }

        if ($filters['date_to'] !== '') {
            $query->whereDate('timestamp', '<=', $filters['date_to']);
        }

        return $query;
    }

    /**
     * Shape a log for the Inertia page without exposing extra user fields.
     */
    private function mapLog(AuditLog $log): array
    {
        return [
            'id' => $log->id,
            'action' => $log->action,
            'entity' => $log->entity,
            'entity_id' => $log->entity_id,
            'description' => $log->description,
            'timestamp' => $log->timestamp?->format('Y-m-d H:i:s'),
            'user' => $log->user ? [
                'id' => $log->user->id,
                'name' => $log->user->name,
                'email' => $log->user->email,
            ] : null,
        ];
    }
}
