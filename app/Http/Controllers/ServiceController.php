<?php

namespace App\Http\Controllers;

use App\Models\Service;
use App\Services\AuditLogger;
use Illuminate\Http\Request;
use Inertia\Inertia;

class ServiceController extends Controller
{
    public function index()
    {
        return Inertia::render('DentalServices', [
            'services' => Service::all(),
            'auth' => [
                'user' => auth()->user(),
            ],
        ]);
    }

    public function list()
    {
        $services = Service::select('id', 'name', 'price', 'duration', 'pricing_type')->get();

        return response()->json(['services' => $services]);
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'name'         => 'required|string|max:255',
            'description'  => 'nullable|string',
            'price'        => 'required|string|max:255',
            'duration'     => 'nullable|integer|min:5|max:480',
            'pricing_type' => 'nullable|in:fixed,variable',
        ]);

        $validated['duration'] = $validated['duration']
            ?? Service::DEFAULT_DURATION_MINUTES;

        $validated['pricing_type'] = $validated['pricing_type']
            ?? Service::PRICING_FIXED;

        $service = Service::create($validated);

        AuditLogger::record(
            'created',
            'service',
            $service->id,
            "Created service \"{$service->name}\" (#{$service->id}) at "
                .$this->auditMoney($service->price)
                ." ({$service->pricing_type}, {$service->effectiveDuration()} min)."
        );

        return redirect()->route('services.index');
    }

    public function update(Request $request, Service $service)
    {
        $validated = $request->validate([
            'name'         => 'required|string|max:255',
            'description'  => 'nullable|string',
            'price'        => 'required|string|max:255',
            'duration'     => 'nullable|integer|min:5|max:480',
            'pricing_type' => 'nullable|in:fixed,variable',
        ]);

        $validated['duration'] = $validated['duration']
            ?? $service->effectiveDuration();

        $validated['pricing_type'] = $validated['pricing_type']
            ?? $service->pricing_type
            ?? Service::PRICING_FIXED;

        $before = $service->only(['name', 'description', 'price', 'duration', 'pricing_type']);
        $service->update($validated);

        $changes = AuditLogger::changes($before, $service->only(array_keys($before)), [
            'name' => 'name',
            'description' => 'description',
            'price' => 'price',
            'duration' => 'duration',
            'pricing_type' => 'pricing type',
        ]);

        if ($changes !== '') {
            AuditLogger::record(
                'updated',
                'service',
                $service->id,
                "Updated service \"{$service->name}\" (#{$service->id}): {$changes}."
            );
        }

        return redirect()->route('services.index');
    }

    public function destroy(Service $service)
    {
        $serviceId = $service->id;
        $serviceName = $service->name;

        $service->delete();

        AuditLogger::record(
            'deleted',
            'service',
            $serviceId,
            "Deleted service \"{$serviceName}\" (#{$serviceId})."
        );

        return redirect()->route('services.index');
    }

    /**
     * Format a peso amount for audit descriptions.
     */
    protected function auditMoney($amount): string
    {
        return '₱'.number_format((float) $amount, 2);
    }
}
