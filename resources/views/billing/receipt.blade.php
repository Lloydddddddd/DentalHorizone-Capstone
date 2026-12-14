<!DOCTYPE html>
<html lang="{{ str_replace('_', '-', app()->getLocale()) }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Receipt {{ $payload['receipt_number'] }} &middot; {{ $payload['clinic']['name'] }}</title>
    <style>
        * { box-sizing: border-box; }
        body {
            margin: 0;
            background: #f1f5f9;
            color: #0f172a;
            font-family: "DM Sans", "Segoe UI", Helvetica, Arial, sans-serif;
            font-size: 14px;
            line-height: 1.55;
        }
        .toolbar {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            max-width: 820px;
            margin: 24px auto 0;
            padding: 0 16px;
        }
        .toolbar a {
            color: #475569;
            font-size: 13px;
            font-weight: 600;
            text-decoration: none;
        }
        .toolbar a:hover { color: #082b46; }
        .toolbar button {
            border: 0;
            border-radius: 10px;
            background: #082b46;
            color: #ffffff;
            cursor: pointer;
            font: inherit;
            font-size: 13px;
            font-weight: 600;
            padding: 11px 18px;
        }
        .toolbar button:hover { background: #103e61; }
        .sheet {
            position: relative;
            overflow: hidden;
            max-width: 820px;
            margin: 16px auto 48px;
            padding: 48px;
            background: #ffffff;
            border: 1px solid #e2e8f0;
            border-radius: 14px;
        }
        .sheet > :not(.watermark) { position: relative; z-index: 1; }
        .watermark {
            align-items: center;
            border: 10px solid rgba(220, 38, 38, 0.14);
            border-radius: 14px;
            color: rgba(220, 38, 38, 0.14);
            display: flex;
            font-size: 110px;
            font-weight: 800;
            letter-spacing: 0.18em;
            left: 50%;
            padding: 6px 34px;
            pointer-events: none;
            position: absolute;
            top: 50%;
            transform: translate(-50%, -50%) rotate(-28deg);
            z-index: 0;
        }
        .doc-header {
            display: flex;
            flex-wrap: wrap;
            align-items: flex-start;
            justify-content: space-between;
            gap: 20px;
            padding-bottom: 24px;
            border-bottom: 2px solid #082b46;
        }
        .eyebrow {
            margin: 0;
            color: #082b46;
            font-size: 12px;
            font-weight: 700;
            letter-spacing: 0.18em;
            text-transform: uppercase;
        }
        .doc-header h1 {
            margin: 6px 0 0;
            font-size: 30px;
            line-height: 1.2;
            letter-spacing: -0.02em;
        }
        .muted { color: #64748b; }
        .small { font-size: 12px; }
        .strong { font-weight: 600; }
        .void-badge {
            display: inline-block;
            margin-top: 10px;
            border: 1px solid #fca5a5;
            border-radius: 999px;
            background: #fef2f2;
            color: #b91c1c;
            font-size: 11px;
            font-weight: 700;
            letter-spacing: 0.14em;
            padding: 4px 12px;
            text-transform: uppercase;
        }
        .meta {
            display: grid;
            grid-template-columns: repeat(4, minmax(0, 1fr));
            gap: 18px;
            padding: 24px 0;
            border-bottom: 1px solid #e2e8f0;
        }
        .label {
            margin: 0;
            color: #94a3b8;
            font-size: 10.5px;
            font-weight: 700;
            letter-spacing: 0.12em;
            text-transform: uppercase;
        }
        .value { margin: 3px 0 0; font-weight: 600; }
        .mono { font-family: "SFMono-Regular", Consolas, monospace; letter-spacing: 0.02em; }
        .parties {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 28px;
            padding: 24px 0;
            border-bottom: 1px solid #e2e8f0;
        }
        .parties p { margin: 2px 0; }
        table { width: 100%; border-collapse: collapse; }
        .items { margin-top: 26px; }
        .items th {
            padding: 0 10px 8px;
            border-bottom: 1px solid #cbd5e1;
            color: #94a3b8;
            font-size: 10.5px;
            font-weight: 700;
            letter-spacing: 0.1em;
            text-align: left;
            text-transform: uppercase;
        }
        .items td {
            padding: 12px 10px;
            border-bottom: 1px solid #e2e8f0;
            vertical-align: top;
        }
        .items th:first-child, .items td:first-child { padding-left: 0; }
        .items th:last-child, .items td:last-child { padding-right: 0; }
        .num { text-align: right; }
        .totals {
            width: 320px;
            max-width: 100%;
            margin: 24px 0 0 auto;
            border-top: 1px solid #e2e8f0;
        }
        .totals div {
            display: flex;
            justify-content: space-between;
            gap: 24px;
            padding: 6px 0;
        }
        .totals .grand {
            margin-top: 4px;
            padding-top: 10px;
            border-top: 1px solid #cbd5e1;
            font-size: 15px;
            font-weight: 700;
        }
        .payment-box {
            margin-top: 34px;
            border: 1px solid #e2e8f0;
            border-radius: 12px;
            background: #f8fafc;
            padding: 18px 20px;
        }
        .payment-box h2 { margin: 0 0 10px; font-size: 15px; }
        .payment-box .row {
            display: flex;
            justify-content: space-between;
            gap: 24px;
            padding: 3px 0;
        }
        .void-note {
            margin-top: 28px;
            border: 1px solid #fecaca;
            border-radius: 10px;
            background: #fef2f2;
            color: #991b1b;
            font-size: 13px;
            font-weight: 600;
            padding: 12px 16px;
            text-align: center;
        }
        .doc-footer {
            margin-top: 34px;
            padding-top: 18px;
            border-top: 1px solid #e2e8f0;
            color: #94a3b8;
            font-size: 11.5px;
        }
        @media (max-width: 720px) {
            .sheet { margin: 12px; padding: 28px 22px; }
            .meta { grid-template-columns: repeat(2, minmax(0, 1fr)); }
            .parties { grid-template-columns: 1fr; }
        }
        @media print {
            @page { margin: 14mm; }
            body { background: #ffffff; font-size: 12px; }
            .no-print { display: none !important; }
            .sheet {
                max-width: none;
                margin: 0;
                padding: 0;
                border: 0;
                border-radius: 0;
                overflow: visible;
            }
            .watermark { position: fixed; }
            .items tr { page-break-inside: avoid; }
            a { color: inherit; text-decoration: none; }
        }
    </style>
</head>
<body>
    <div class="toolbar no-print">
        <a href="{{ route('billing.index') }}" onclick="window.close(); setTimeout(function () { window.location.href = '{{ route('billing.index') }}'; }, 300); return false;">&larr; Back to billing</a>
        <button type="button" onclick="window.print()">Download / Print</button>
    </div>

    <main class="sheet">
        @if ($isVoid)
            <div class="watermark" aria-hidden="true">VOID</div>
        @endif

        <header class="doc-header">
            <div>
                <p class="eyebrow">{{ $payload['clinic']['name'] }}</p>
                <p class="muted small">Payment receipt</p>
            </div>
            <div>
                <h1>Receipt</h1>
                @if ($isVoid)
                    <span class="void-badge">VOID</span>
                @endif
            </div>
        </header>

        <section class="meta">
            <div>
                <p class="label">Receipt number</p>
                <p class="value mono">{{ $payload['receipt_number'] }}</p>
            </div>
            <div>
                <p class="label">Bill number</p>
                <p class="value">#{{ $payload['bill']['number'] }}</p>
            </div>
            <div>
                <p class="label">Billing date</p>
                <p class="value">{{ $payload['bill']['billing_date'] }}</p>
            </div>
            <div>
                <p class="label">Issued</p>
                <p class="value">{{ \Carbon\Carbon::parse($payload['issued_at'])->format('M j, Y g:i A') }}</p>
            </div>
        </section>

        <section class="parties">
            <div>
                <p class="label">Received from</p>
                <p class="strong">{{ $payload['patient']['name'] }}</p>
                @if ($payload['patient']['phone'])
                    <p class="muted">{{ $payload['patient']['phone'] }}</p>
                @endif
            </div>
            <div>
                <p class="label">Clinic</p>
                <p class="strong">{{ $payload['clinic']['name'] }}</p>
                @if ($payload['clinic']['address'])
                    <p class="muted">{{ $payload['clinic']['address'] }}</p>
                @endif
                @if ($payload['clinic']['phone'])
                    <p class="muted">{{ $payload['clinic']['phone'] }}</p>
                @endif
                @if ($payload['clinic']['email'])
                    <p class="muted">{{ $payload['clinic']['email'] }}</p>
                @endif
            </div>
        </section>

        <table class="items">
            <thead>
                <tr>
                    <th>Service</th>
                    <th>Description</th>
                    <th class="num">Qty</th>
                    <th class="num">Unit price</th>
                    <th class="num">Subtotal</th>
                </tr>
            </thead>
            <tbody>
                @forelse ($payload['items'] as $item)
                    <tr>
                        <td>
                            <span class="strong">{{ $item['name'] }}</span>
                            @if (! empty($item['teeth']))
                                <span class="muted small" style="display:block;">Tooth {{ implode(', ', $item['teeth']) }}</span>
                            @endif
                        </td>
                        <td>{{ $item['description'] ?: '—' }}</td>
                        <td class="num">{{ $item['quantity'] }}</td>
                        <td class="num">&#8369;{{ number_format($item['unit_price'], 2) }}</td>
                        <td class="num">&#8369;{{ number_format($item['subtotal'], 2) }}</td>
                    </tr>
                @empty
                    <tr>
                        <td colspan="5" class="muted">No line items recorded.</td>
                    </tr>
                @endforelse
            </tbody>
        </table>

        <section class="totals">
            <div>
                <span class="muted">Subtotal</span>
                <span>&#8369;{{ number_format($payload['bill']['subtotal'], 2) }}</span>
            </div>
            <div>
                <span class="muted">Discount</span>
                <span>&#8369;{{ number_format($payload['bill']['discount'], 2) }}</span>
            </div>
            <div class="grand">
                <span>Total</span>
                <span>&#8369;{{ number_format($payload['bill']['total'], 2) }}</span>
            </div>
        </section>

        <section class="payment-box">
            <h2>Payment received</h2>
            <div class="row">
                <span class="muted">Date</span>
                <span>{{ $payload['payment']['date'] }}</span>
            </div>
            <div class="row">
                <span class="muted">Method</span>
                <span>{{ $payload['payment']['method'] ?: 'Not recorded' }}</span>
            </div>
            <div class="row">
                <span class="muted">Amount for this payment</span>
                <span class="strong">&#8369;{{ number_format($payload['payment']['amount'], 2) }}</span>
            </div>
            <div class="row">
                <span class="muted">Total paid on this bill</span>
                <span>&#8369;{{ number_format($payload['bill']['amount_paid'], 2) }}</span>
            </div>
            <div class="row">
                <span class="muted">Balance after this payment</span>
                <span class="strong">&#8369;{{ number_format($payload['bill']['balance'], 2) }}</span>
            </div>
            <div class="row">
                <span class="muted">Bill status at this payment</span>
                <span>{{ $payload['bill']['status'] }}</span>
            </div>
        </section>

        @if ($isVoid)
            <div class="void-note">
                This receipt is marked VOID and is not a valid charge. Please contact the clinic with any questions.
            </div>
        @endif

        <footer class="doc-footer">
            This receipt was system-generated by {{ $payload['clinic']['name'] }} and captures the bill
            exactly as it was when the payment above was recorded. Please contact the clinic if anything
            here looks incorrect.
        </footer>
    </main>
</body>
</html>
