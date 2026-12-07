<?php

namespace App\Providers;

use Inertia\Inertia;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Vite;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        Vite::prefetch(concurrency: 3);

        // gate for admin-only user creation
        Gate::define('create-user', function ($user) {
            return $user->is_admin;
        });

        // Audit logs contain security-sensitive clinic activity.
        Gate::define('view-audit-logs', function ($user) {
            return $user->is_admin;
        });

        // Share auth user with Inertia
        Inertia::share([
            'auth' => [
                'user' => fn () => Auth::user(),
            ],
        ]);
    }
}
