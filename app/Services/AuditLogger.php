<?php

namespace App\Services;

use App\Models\AuditLog;
use Illuminate\Support\Facades\Auth;

class AuditLogger
{
    /**
     * Write one audit trail entry.
     *
     * Audit logging must never interrupt a clinic action, so a failed write is
     * reported and the caller continues normally.
     */
    public static function record(
        string $action,
        string $entity,
        int|string|null $entityId = null,
        ?string $description = null,
        ?int $userId = null
    ): ?AuditLog {
        try {
            return AuditLog::create([
                'user_id' => $userId ?? Auth::id(),
                'action' => $action,
                'entity' => $entity,
                'entity_id' => $entityId,
                'description' => $description,
                'timestamp' => now(),
            ]);
        } catch (\Throwable $exception) {
            report($exception);

            return null;
        }
    }

    /**
     * Build a compact "field: old → new" summary from two snapshots.
     *
     * @param  array<string, mixed>  $before
     * @param  array<string, mixed>  $after
     * @param  array<string, string>  $labels
     */
    public static function changes(array $before, array $after, array $labels): string
    {
        $parts = [];

        foreach ($labels as $field => $label) {
            $old = $before[$field] ?? null;
            $new = $after[$field] ?? null;

            if (self::sameValue($old, $new)) {
                continue;
            }

            $parts[] = sprintf(
                '%s: %s → %s',
                $label,
                self::stringValue($old),
                self::stringValue($new)
            );
        }

        return implode('; ', $parts);
    }

    private static function sameValue(mixed $old, mixed $new): bool
    {
        if (is_numeric($old) && is_numeric($new)) {
            return (float) $old === (float) $new;
        }

        return (string) ($old ?? '') === (string) ($new ?? '');
    }

    private static function stringValue(mixed $value): string
    {
        if ($value === null || $value === '') {
            return '—';
        }

        if (is_bool($value)) {
            return $value ? 'yes' : 'no';
        }

        return (string) $value;
    }
}
