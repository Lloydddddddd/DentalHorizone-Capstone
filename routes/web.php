<?php

use App\Http\Controllers\AppointmentController;
use App\Http\Controllers\AuditLogController;
use App\Http\Controllers\Auth\AuthenticatedSessionController;
use App\Http\Controllers\BillingController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\DentistAvailabilityController;
use App\Http\Controllers\PatientController;
use App\Http\Controllers\PatientPortal\AuthController as PatientAuthController;
use App\Http\Controllers\PatientPortal\PortalController as PatientPortalController;
use App\Http\Controllers\PatientPortal\ProfileController as PatientProfileController;
use App\Http\Controllers\PatientVisitHistoryController;
use App\Http\Controllers\ProfileController;
use App\Http\Controllers\ReportController;
use App\Http\Controllers\ServiceController;
use App\Models\Service;
use Illuminate\Support\Facades\Route;
use Inertia\Inertia;

Route::get('/', function () {
    return Inertia::render('Landing', [
        'services' => Service::all(),
    ]);
})->name('landing');

// Public booking route (patients can book without login)
Route::post('/appointments/public-store', [AppointmentController::class, 'publicStore'])
    ->middleware('throttle:10,1')
    ->name('appointments.publicStore');

Route::get('/login', fn () => Inertia::render('Auth/Login'))->name('login');

/*
|--------------------------------------------------------------------------
| Patient Portal (separate guard from staff)
|--------------------------------------------------------------------------
*/
// The separate patient login page is gone: /login accepts both staff and
// patient credentials. This alias keeps old bookmarks/links working.
Route::redirect('/patient/login', '/login')->name('patient.login');

Route::middleware('guest:patient')->group(function () {
    Route::get('/patient/forgot-password', [PatientAuthController::class, 'showForgotPassword'])->name('patient.password.request');
    Route::post('/patient/forgot-password', [PatientAuthController::class, 'sendForgotPassword'])->name('patient.password.email');
    Route::get('/patient/reset-password/{token}', [PatientAuthController::class, 'showResetPassword'])->name('patient.password.reset');
    Route::post('/patient/reset-password', [PatientAuthController::class, 'resetPassword'])->name('patient.password.update');
});

Route::middleware('auth:patient')->group(function () {
    Route::post('/patient/logout', [PatientAuthController::class, 'logout'])->name('patient.logout');
    Route::get('/patient/dashboard', [PatientPortalController::class, 'dashboard'])->name('patient.dashboard');
    Route::get('/patient/billing/{bill}/payments/{payment}/receipt', [BillingController::class, 'receipt'])
        ->whereNumber('bill')
        ->whereNumber('payment')
        ->name('patient.receipt');
    Route::get('/patient/book', [PatientPortalController::class, 'bookForm'])->name('patient.book.create');
    Route::post('/patient/book', [AppointmentController::class, 'publicStore'])->name('patient.book.store');
    Route::get('/patient/profile', [PatientProfileController::class, 'edit'])->name('patient.profile.edit');
    Route::patch('/patient/profile', [PatientProfileController::class, 'update'])->name('patient.profile.update');
});

// Email verification links must work signed-out (clicked from an inbox,
// possibly on another device): the secret token authorizes completion.
Route::get('/patient/profile/verify-email/{token}', [PatientProfileController::class, 'verifyEmail'])
    ->name('patient.profile.verifyEmail');
// Public availability check (used by Landing page)
Route::get('/slots/check', [DentistAvailabilityController::class, 'checkAvailability'])->name('slots.check');
Route::get('/slots/availability', [DentistAvailabilityController::class, 'monthAvailability'])->name('slots.availability');
Route::get('/slots/times', [DentistAvailabilityController::class, 'timeSlots'])->name('slots.times');

/*
|--------------------------------------------------------------------------
| Authenticated Routes
|--------------------------------------------------------------------------
*/
Route::middleware(['auth', 'verified'])->group(function () {

    // Dashboard
    Route::get('/dashboard', [DashboardController::class, 'index'])->name('dashboard');

    // Billing
    Route::get('/billing', [BillingController::class, 'index'])->name('billing.index');
    Route::post('/billing/{bill}/pay', [BillingController::class, 'recordPayment'])->name('billing.pay');
    Route::put('/billing/{bill}/items', [BillingController::class, 'updateItems'])->name('billing.items');
    Route::get('/billing/{bill}/payments/{payment}/receipt', [BillingController::class, 'receipt'])
        ->whereNumber('bill')
        ->whereNumber('payment')
        ->name('billing.receipt');

    // Profile
    Route::get('/profile', [ProfileController::class, 'edit'])->name('profile.edit');
    Route::patch('/profile', [ProfileController::class, 'update'])->name('profile.update');
    Route::delete('/profile', [ProfileController::class, 'destroy'])->name('profile.destroy');

    // Patients
    Route::resource('patients', PatientController::class);
    Route::get('patients/{patient}/visit-record', [PatientController::class, 'visitRecord'])->name('patients.visitRecord');
    Route::post('patients/{patient}/archive', [PatientController::class, 'archive'])->name('patients.archive');
    Route::post('archived-patients/{archived}/restore', [PatientController::class, 'restore'])->name('archived-patients.restore');

    // Other Resources
    Route::resource('visit-histories', PatientVisitHistoryController::class);

    // JSON endpoint for services
    Route::get('/services/list', [ServiceController::class, 'list'])->name('services.list');
    // ✅ Dental Services
    Route::resource('services', ServiceController::class);

    // Page Routes
    Route::get('/patients', [PatientController::class, 'index'])->name('patients.index');

    // Appointments main table
    Route::resource('appointments', AppointmentController::class);

    // Upcoming & Missed Appointments
    Route::get('/Appointments/Upcoming', [AppointmentController::class, 'upcoming'])->name('appointments.upcoming');
    Route::get('/Appointments/Missed', [AppointmentController::class, 'missed'])->name('appointments.missed');

    // Reschedule & Cancel
    Route::put('/appointments/{id}/reschedule', [AppointmentController::class, 'reschedule'])->name('appointments.reschedule');
    Route::put('/appointments/{id}/cancel', [AppointmentController::class, 'cancel'])->name('appointments.cancel');
    Route::patch('/appointments/{id}/status', [AppointmentController::class, 'updateStatus'])->name('appointments.status');

    Route::get('/payments', fn () => Inertia::render('Payments/Index'))->name('payments.index');

    // Reports & Analytics
    Route::get('/reports', [ReportController::class, 'index'])->name('reports.index');
    Route::get('/reports/export', [ReportController::class, 'export'])->name('reports.export');

    // Audit Logs (admin only)
    Route::get('/audit-logs', [AuditLogController::class, 'index'])
        ->middleware('can:view-audit-logs')
        ->name('audit-logs.index');
    Route::get('/audit-logs/export', [AuditLogController::class, 'export'])
        ->middleware('can:view-audit-logs')
        ->name('audit-logs.export');

    Route::get('/settings', fn () => Inertia::render('Settings/Index'))->name('settings.index');

    // Daily Slots Management (Admin)
    Route::get('/slots', [DentistAvailabilityController::class, 'index'])->name('slots.index');
    Route::post('/slots', [DentistAvailabilityController::class, 'store'])->name('slots.store');
    Route::put('/slots/{slot}', [DentistAvailabilityController::class, 'update'])->name('slots.update');
    Route::delete('/slots/{slot}', [DentistAvailabilityController::class, 'destroy'])->name('slots.destroy');
});

require __DIR__.'/auth.php';

/*
|--------------------------------------------------------------------------
| Logout
|--------------------------------------------------------------------------
*/
Route::post('/logout', [AuthenticatedSessionController::class, 'destroy'])->name('logout');
