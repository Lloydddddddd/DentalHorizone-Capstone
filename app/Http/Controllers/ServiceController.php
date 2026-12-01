<?php

namespace App\Http\Controllers;

use App\Models\Service;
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
        $services = Service::select('id', 'name', 'price', 'duration')->get();

        return response()->json(['services' => $services]);
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'name'        => 'required|string|max:255',
            'description' => 'nullable|string',
            'price'       => 'required|string|max:255',
            'duration'    => 'nullable|integer|min:5|max:480',
        ]);

        $validated['duration'] = $validated['duration']
            ?? Service::DEFAULT_DURATION_MINUTES;

        Service::create($validated);

        return redirect()->route('services.index');
    }

    public function update(Request $request, Service $service)
    {
        $validated = $request->validate([
            'name'        => 'required|string|max:255',
            'description' => 'nullable|string',
            'price'       => 'required|string|max:255',
            'duration'    => 'nullable|integer|min:5|max:480',
        ]);

        $validated['duration'] = $validated['duration']
            ?? $service->effectiveDuration();

        $service->update($validated);

        return redirect()->route('services.index');
    }

    public function destroy(Service $service)
    {
        $service->delete();

        return redirect()->route('services.index');
    }
}
