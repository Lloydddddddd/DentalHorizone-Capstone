<?php

namespace Database\Seeders;

use Carbon\Carbon;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

/**
 * Reset the clinical/billing records to a small, presentation-ready set.
 *
 * DESTRUCTIVE: truncates patients, appointments, bills, payments, receipts
 * and audit logs. It deliberately keeps the admin user, the service catalog
 * and daily slots, and adds the next five bookable days.
 *
 * Run with:
 *   php artisan db:seed --class=PresentationDemoSeeder
 *
 * Re-running it restores this exact demo scenario, so it can be used again
 * if the data gets messy while rehearsing the presentation.
 */
class PresentationDemoSeeder extends Seeder
{
    public function run(): void
    {
        $now = Carbon::now();

        $this->truncateClinicalData();

        [$cleaning, $extraction, $jacket] = $this->services();

        $patientIds = $this->patients($now);
        $appointmentIds = $this->appointments($now, $patientIds);
        $billIds = $this->billsAndPayments(
            $now,
            $patientIds,
            $appointmentIds,
            [$cleaning, $extraction, $jacket]
        );

        $this->futureSlots($now);
        $this->auditTrail($now, $patientIds, $appointmentIds, $billIds);
    }

    private function truncateClinicalData(): void
    {
        DB::statement('SET FOREIGN_KEY_CHECKS=0');

        foreach ([
            'bill_receipts',
            'payments',
            'bill_items',
            'bills',
            'appointment_service',
            'appointments',
            'patient_visit_histories',
            'archived_patients',
            'audit_logs',
            'patients',
        ] as $table) {
            DB::table($table)->truncate();
        }

        DB::statement('SET FOREIGN_KEY_CHECKS=1');
    }

    /**
     * @return array{0:int,1:int,2:int} Cleaning, Tooth Extraction, Jacket ids
     */
    private function services(): array
    {
        $resolve = function (string $name, float $price, string $pricingType): int {
            $existing = DB::table('services')->where('name', $name)->first();

            if ($existing) {
                return (int) $existing->id;
            }

            return (int) DB::table('services')->insertGetId([
                'name' => $name,
                'description' => null,
                'price' => $price,
                'duration' => 30,
                'pricing_type' => $pricingType,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        };

        return [
            $resolve('Cleaning', 500, 'fixed'),
            $resolve('Tooth Extraction', 2500, 'variable'),
            $resolve('Jacket', 500, 'variable'),
        ];
    }

    /**
     * @return array<string,int>
     */
    private function patients(Carbon $now): array
    {
        $rows = [
            'maria' => [
                'Maria Santos', '12 Mabini Street, Quezon City', '09171234567',
                'maria.santos@example.com', 34, 'Teacher',
            ],
            'juan' => [
                'Juan Dela Cruz', '45 Ayala Avenue, Makati City', '09182345678',
                'juan.delacruz@example.com', 45, 'Civil Engineer',
            ],
            'carlo' => [
                'Carlo Mendoza', '8 Roxas Boulevard, Manila', '09204567890',
                'carlo.mendoza@example.com', 52, 'Business Owner',
            ],
            'ana' => [
                'Ana Reyes', '23 Ortigas Avenue, Pasig City', '09193456789',
                'ana.reyes@example.com', 28, 'Nurse',
            ],
            'liza' => [
                'Liza Garcia', '77 Rizal Avenue, Caloocan City', '09215678901',
                'liza.garcia@example.com', 21, 'Student',
            ],
        ];

        $ids = [];

        foreach ($rows as $key => [$name, $address, $phone, $email, $age, $occupation]) {
            $created = $now->copy()->subDays(6);

            $ids[$key] = (int) DB::table('patients')->insertGetId([
                'patient_name' => $name,
                'address' => $address,
                'telephone' => $phone,
                'email' => $email,
                'age' => $age,
                'occupation' => $occupation,
                'created_at' => $created,
                'updated_at' => $created,
            ]);
        }

        return $ids;
    }

    /**
     * @param  array<string,int>  $patients
     * @return array<string,int>
     */
    private function appointments(Carbon $now, array $patients): array
    {
        $rows = [
            // Completed visit: fully paid in two installments.
            'maria' => [
                'date_of_visit' => $now->copy()->subDays(5)->setTime(10, 0),
                'next_appointment' => null,
                'visit_status' => 'completed',
                'complaint' => 'Routine dental cleaning',
                'debit' => 500,
                'credit' => 500,
                'balance' => 0,
                'note' => 'Cleaning completed. Paid in two installments.',
                'created_at' => $now->copy()->subDays(6),
            ],
            // Completed visit: partial payment, balance still open.
            'juan' => [
                'date_of_visit' => $now->copy()->subDays(4)->setTime(14, 0),
                'next_appointment' => null,
                'visit_status' => 'completed',
                'complaint' => 'Severe toothache, lower right molar',
                'debit' => 2500,
                'credit' => 1000,
                'balance' => 1500,
                'note' => 'Extraction completed; balance to be settled on next visit.',
                'created_at' => $now->copy()->subDays(5),
            ],
            // Upcoming: tomorrow afternoon (two services).
            'carlo' => [
                'date_of_visit' => null,
                'next_appointment' => $now->copy()->addDay()->setTime(15, 0),
                'visit_status' => 'confirmed',
                'complaint' => 'Wisdom tooth extraction and cleaning',
                'debit' => 3000,
                'credit' => 0,
                'balance' => 3000,
                'note' => 'Booked online.',
                'created_at' => $now,
            ],
            // Upcoming: two days from now, morning.
            'ana' => [
                'date_of_visit' => null,
                'next_appointment' => $now->copy()->addDays(2)->setTime(10, 0),
                'visit_status' => 'pending',
                'complaint' => 'Stained teeth, requests cleaning',
                'debit' => 500,
                'credit' => 0,
                'balance' => 500,
                'note' => 'Booked online.',
                'created_at' => $now,
            ],
            // Cancelled after payment: bill voided; receipts kept for audit only.
            'liza' => [
                'date_of_visit' => $now->copy()->subDays(3)->setTime(11, 0),
                'next_appointment' => null,
                'visit_status' => 'cancelled',
                'complaint' => 'Jacket crown fitting',
                'debit' => 500,
                'credit' => 500,
                'balance' => 0,
                'note' => 'Patient cancelled after payment; bill voided.',
                'created_at' => $now->copy()->subDays(4),
            ],
        ];

        $ids = [];

        foreach ($rows as $key => $row) {
            $ids[$key] = (int) DB::table('appointments')->insertGetId([
                'patient_id' => $patients[$key],
                'user_id' => null,
                'complaint' => $row['complaint'],
                'date_of_visit' => $row['date_of_visit'],
                'next_appointment' => $row['next_appointment'],
                'visit_status' => $row['visit_status'],
                'appointment_status' => null,
                'debit' => $row['debit'],
                'credit' => $row['credit'],
                'balance' => $row['balance'],
                'note' => $row['note'],
                'created_at' => $row['created_at'],
                'updated_at' => $row['created_at'],
            ]);
        }

        // Services availed per appointment (pivot rows used by Billing).
        $pivot = [
            'maria' => [[$this->serviceId('Cleaning'), null, null, $now->copy()->subDays(5)]],
            'juan' => [[$this->serviceId('Tooth Extraction'), null, [30], $now->copy()->subDays(4)]],
            'carlo' => [
                [$this->serviceId('Tooth Extraction'), 'Wisdom tooth (18)', [18], $now],
                [$this->serviceId('Cleaning'), null, null, $now],
            ],
            'ana' => [[$this->serviceId('Cleaning'), null, null, $now]],
            'liza' => [[$this->serviceId('Jacket'), 'Tooth 12', [12], $now->copy()->subDays(3)]],
        ];

        foreach ($pivot as $key => $services) {
            foreach ($services as [$serviceId, $note, $teeth, $timestamp]) {
                DB::table('appointment_service')->insert([
                    'appointment_id' => $ids[$key],
                    'service_id' => $serviceId,
                    'note' => $note,
                    'teeth' => $teeth ? json_encode($teeth) : null,
                    'created_at' => $timestamp,
                    'updated_at' => $timestamp,
                ]);
            }
        }

        return $ids;
    }

    /**
     * @param  array<string,int>  $patients
     * @param  array<string,int>  $appointments
     * @param  array{0:int,1:int,2:int}  $services
     * @return array<string,int>
     */
    private function billsAndPayments(Carbon $now, array $patients, array $appointments, array $services): array
    {
        [$cleaning, $extraction, $jacket] = $services;

        $rows = [
            'maria' => [
                'billing_date' => $now->copy()->subDays(5)->setTime(10, 0),
                'items' => [
                    ['service_id' => $cleaning, 'unit_price' => 500, 'teeth' => null],
                ],
                'amount_paid' => 500,
                'payment_status' => 'paid',
                'updated_at' => $now->copy()->subDays(4)->setTime(9, 15),
                'payments' => [
                    [200, 'cash', $now->copy()->subDays(5)->setTime(10, 5)],
                    [300, 'gcash', $now->copy()->subDays(4)->setTime(9, 15)],
                ],
            ],
            'juan' => [
                'billing_date' => $now->copy()->subDays(4)->setTime(14, 0),
                'items' => [
                    ['service_id' => $extraction, 'unit_price' => 2500, 'teeth' => [30]],
                ],
                'amount_paid' => 1000,
                'payment_status' => 'partial',
                'updated_at' => $now->copy()->subDays(4)->setTime(14, 10),
                'payments' => [
                    [1000, 'gcash', $now->copy()->subDays(4)->setTime(14, 10)],
                ],
            ],
            'carlo' => [
                'billing_date' => $now,
                'items' => [
                    ['service_id' => $extraction, 'unit_price' => 2500, 'teeth' => [18]],
                    ['service_id' => $cleaning, 'unit_price' => 500, 'teeth' => null],
                ],
                'amount_paid' => 0,
                'payment_status' => 'unpaid',
                'updated_at' => $now,
                'payments' => [],
            ],
            'ana' => [
                'billing_date' => $now,
                'items' => [
                    ['service_id' => $cleaning, 'unit_price' => 500, 'teeth' => null],
                ],
                'amount_paid' => 0,
                'payment_status' => 'unpaid',
                'updated_at' => $now,
                'payments' => [],
            ],
            'liza' => [
                'billing_date' => $now->copy()->subDays(3)->setTime(11, 0),
                'items' => [
                    ['service_id' => $jacket, 'unit_price' => 500, 'teeth' => [12]],
                ],
                'amount_paid' => 500,
                'payment_status' => 'cancelled',
                'updated_at' => $now->copy()->subDays(2),
                'payments' => [
                    [500, 'cash', $now->copy()->subDays(3)->setTime(11, 5)],
                ],
            ],
        ];

        $billIds = [];

        foreach ($rows as $key => $row) {
            $subtotal = array_sum(array_map(
                fn (array $item) => $item['unit_price'] * 1,
                $row['items']
            ));

            $isCancelled = $row['payment_status'] === 'cancelled';
            $balance = $isCancelled ? 0 : max(0, $subtotal - $row['amount_paid']);

            $billIds[$key] = (int) DB::table('bills')->insertGetId([
                'patient_id' => $patients[$key],
                'appointment_id' => $appointments[$key],
                'subtotal' => $subtotal,
                'discount' => 0,
                'total_amount' => $subtotal,
                'amount_paid' => $row['amount_paid'],
                'balance' => $balance,
                'payment_status' => $row['payment_status'],
                'billing_date' => $row['billing_date'],
                'created_at' => $row['billing_date'],
                'updated_at' => $row['updated_at'],
            ]);

            foreach ($row['items'] as $item) {
                DB::table('bill_items')->insert([
                    'bill_id' => $billIds[$key],
                    'service_id' => $item['service_id'],
                    'description' => null,
                    'quantity' => 1,
                    'unit_price' => $item['unit_price'],
                    'subtotal' => $item['unit_price'],
                    'teeth' => $item['teeth'] ? json_encode($item['teeth']) : null,
                    'is_added_service' => false,
                    'created_at' => $row['billing_date'],
                    'updated_at' => $row['billing_date'],
                ]);
            }

            foreach ($row['payments'] as [$amount, $method, $paidAt]) {
                DB::table('payments')->insert([
                    'bill_id' => $billIds[$key],
                    'amount' => $amount,
                    'payment_method' => $method,
                    'payment_date' => $paidAt,
                    'created_at' => $paidAt,
                    'updated_at' => $paidAt,
                ]);
            }
        }

        return $billIds;
    }

    private function futureSlots(Carbon $now): void
    {
        for ($day = 1; $day <= 5; $day++) {
            $date = $now->copy()->addDays($day)->toDateString();

            DB::table('dentist_availability')->updateOrInsert(
                ['available_date' => $date],
                [
                    'max_slots' => 10,
                    'start_time' => '09:00',
                    'end_time' => '17:00',
                    'is_closed' => false,
                    'notes' => null,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]
            );
        }
    }

    /**
     * @param  array<string,int>  $patients
     * @param  array<string,int>  $appointments
     * @param  array<string,int>  $bills
     */
    private function auditTrail(Carbon $now, array $patients, array $appointments, array $bills): void
    {
        $entries = [
            ['created', 'patient', $patients['maria'], 'Registered new patient Maria Santos.', $now->copy()->subDays(6)],
            ['created', 'appointment', $appointments['maria'], 'Booked appointment #1 for Maria Santos. Services: Cleaning. Status: completed.', $now->copy()->subDays(5)],
            ['payment_recorded', 'bill', $bills['maria'], 'Payment of ₱200.00 (cash) on Bill #1 for Maria Santos. Balance ₱500.00 → ₱300.00.', $now->copy()->subDays(5)],
            ['payment_recorded', 'bill', $bills['maria'], 'Payment of ₱300.00 (gcash) on Bill #1 for Maria Santos. Balance ₱300.00 → ₱0.00.', $now->copy()->subDays(4)],
            ['created', 'patient', $patients['juan'], 'Registered new patient Juan Dela Cruz.', $now->copy()->subDays(5)],
            ['created', 'appointment', $appointments['juan'], 'Booked appointment #2 for Juan Dela Cruz. Services: Tooth Extraction. Status: completed.', $now->copy()->subDays(4)],
            ['payment_recorded', 'bill', $bills['juan'], 'Payment of ₱1,000.00 (gcash) on Bill #2 for Juan Dela Cruz. Balance ₱2,500.00 → ₱1,500.00.', $now->copy()->subDays(4)],
            ['booked_online', 'appointment', $appointments['carlo'], 'Online booking for Carlo Mendoza. Services: Tooth Extraction, Cleaning. Status: confirmed.', $now],
            ['booked_online', 'appointment', $appointments['ana'], 'Online booking for Ana Reyes. Services: Cleaning. Status: pending.', $now],
            ['created', 'appointment', $appointments['liza'], 'Booked appointment #5 for Liza Garcia. Services: Jacket. Status: completed.', $now->copy()->subDays(3)],
            ['payment_recorded', 'bill', $bills['liza'], 'Payment of ₱500.00 (cash) on Bill #5 for Liza Garcia. Balance ₱500.00 → ₱0.00.', $now->copy()->subDays(3)],
            ['bill_voided', 'bill', $bills['liza'], 'Voided Bill #5 for Liza Garcia because appointment #5 was cancelled.', $now->copy()->subDays(2)],
            ['cancelled', 'appointment', $appointments['liza'], 'Cancelled appointment #5 for Liza Garcia (previous status: completed). Linked bill voided.', $now->copy()->subDays(2)],
        ];

        foreach ($entries as [$action, $entity, $entityId, $description, $timestamp]) {
            DB::table('audit_logs')->insert([
                'user_id' => 1,
                'action' => $action,
                'entity' => $entity,
                'entity_id' => $entityId,
                'description' => $description,
                'timestamp' => $timestamp,
                'created_at' => $timestamp,
                'updated_at' => $timestamp,
            ]);
        }
    }

    private function serviceId(string $name): int
    {
        return (int) DB::table('services')->where('name', $name)->value('id');
    }
}
