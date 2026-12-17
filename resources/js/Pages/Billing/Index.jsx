import React, { useState } from "react";
import { Head, router, usePage } from "@inertiajs/react";
import { Search, ChevronRight, X, FileText, CreditCard, Pencil, Lock, Plus, Trash2 } from "lucide-react";
import ClinicLayout from "@/Layouts/ClinicLayout";
import Modal from "@/Components/Modal";

const FILTERS = [
    { key: "all", label: "All" },
    { key: "paid", label: "Paid" },
    { key: "partial", label: "Partial" },
    { key: "unpaid", label: "Unpaid" },
    { key: "cancelled", label: "Cancelled" },
];

export default function BillingIndex({ bills = [], services = [] }) {
    const { props } = usePage();
    const flash = props.flash || {};

    const [activeTab, setActiveTab] = useState("all");
    const [search, setSearch] = useState("");
    
    // Modals state
    const [showViewModal, setShowViewModal] = useState(false);
    const [showPaymentModal, setShowPaymentModal] = useState(false);
    const [showAdjustModal, setShowAdjustModal] = useState(false);
    const [selectedBill, setSelectedBill] = useState(null);
    
    // Payment form state
    const [paymentAmount, setPaymentAmount] = useState("");
    const [discountInput, setDiscountInput] = useState("0");
    const [paymentMethod, setPaymentMethod] = useState("cash");
    const [paymentError, setPaymentError] = useState(null);
    const [processing, setProcessing] = useState(false);

    // Receipt modal state
    const [receiptPaymentId, setReceiptPaymentId] = useState(null);
    const [showReceiptModal, setShowReceiptModal] = useState(false);
    const [receiptPayload, setReceiptPayload] = useState(null);
    const [receiptLoading, setReceiptLoading] = useState(false);
    const [receiptError, setReceiptError] = useState(null);

    // Adjust-bill form state
    const [adjustItems, setAdjustItems] = useState([]);
    const [adjustError, setAdjustError] = useState(null);
    const [adjustProcessing, setAdjustProcessing] = useState(false);
    const [newServiceId, setNewServiceId] = useState("");
    const [adjustExtraCharges, setAdjustExtraCharges] = useState([]);

    // A cancelled appointment is always treated as cancelled for filtering,
    // even if its bill status is stale.
    const getBillStatus = (bill) => {
        if (bill?.is_cancelled) return "cancelled";
        return String(bill?.payment_status || "unpaid").toLowerCase();
    };

    // Filter Logic
    const filteredBills = bills.filter(bill => {
        const matchesTab = activeTab === "all" || getBillStatus(bill) === activeTab;
        const matchesSearch = bill.patient_name.toLowerCase().includes(search.toLowerCase());
        return matchesTab && matchesSearch;
    });

    // Status Badge Helper
    const getStatusPill = (status) => {
        const styles = {
            paid: "bg-[#dcf2ec] text-[#1f7a63]",
            partial: "bg-[#fcefd7] text-[#a5620d]",
            unpaid: "bg-[#fbe5e5] text-[#c14848]",
            cancelled: "bg-slate-100 text-slate-500",
        };
        return (
            <span className={`inline-flex rounded-full px-3 py-1 text-[12px] font-semibold capitalize ${styles[status] || styles.unpaid}`}>
                {status}
            </span>
        );
    };

    const formatDate = (dateString) => {
        if (!dateString) return "—";
        const d = new Date(dateString);
        return d.toLocaleDateString("en-US", { month: 'short', day: 'numeric', year: 'numeric' });
    };

    // "Last Updated" needs the time too: an adjustment made the same day
    // would otherwise look unchanged from the billing date.
    const formatDateTime = (dateString) => {
        if (!dateString) return "—";
        const d = new Date(dateString);
        if (Number.isNaN(d.getTime())) return "—";
        return `${d.toLocaleDateString("en-US", {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
        })} · ${d.toLocaleTimeString("en-US", {
            hour: 'numeric',
            minute: '2-digit',
        })}`;
    };

    const formatPeso = (value) =>
        `₱${Number(value || 0).toLocaleString(undefined, {
            minimumFractionDigits: 2,
        })}`;

    const openReceipt = async (paymentId) => {
        if (!selectedBill) return;

        setReceiptPaymentId(paymentId);
        setShowReceiptModal(true);
        setReceiptLoading(true);
        setReceiptError(null);
        setReceiptPayload(null);

        try {
            const response = await fetch(
                `${route("billing.receipt", [selectedBill.id, paymentId])}?format=json`,
                {
                    headers: { Accept: "application/json" },
                    credentials: "same-origin",
                }
            );

            if (!response.ok) {
                throw new Error("Failed to load receipt.");
            }

            const data = await response.json();
            setReceiptPayload(data.payload);
        } catch {
            setReceiptError("Unable to load this receipt. Please try again.");
        } finally {
            setReceiptLoading(false);
        }
    };

    // Print via a dedicated print window containing the standalone receipt
    // document (same frozen snapshot). Printing the in-modal DOM directly
    // breaks because the dialog's centered/transformed ancestors offset and
    // paginate the sheet incorrectly; the standalone document prints cleanly.
    const printReceipt = () => {
        if (!selectedBill || !receiptPaymentId) return;

        const url = route("billing.receipt", [
            selectedBill.id,
            receiptPaymentId,
        ]);
        const printWindow = window.open(url, "_blank");

        if (!printWindow) {
            window.location.href = url;
            return;
        }

        const startPrint = () => {
            setTimeout(() => {
                try {
                    printWindow.focus();
                    printWindow.print();
                } catch {
                    // Popup was closed before printing; nothing to do.
                }
            }, 250);
        };

        if (printWindow.document?.readyState === "complete") {
            startPrint();
        } else {
            printWindow.addEventListener("load", startPrint);
        }

        printWindow.addEventListener("afterprint", () => {
            try {
                printWindow.close();
            } catch {
                // Already closed by the user.
            }
        });
    };

    const openView = (bill) => {
        setSelectedBill(bill);
        setShowViewModal(true);
    };

    const openPayment = (bill) => {
        setSelectedBill(bill);
        const discount = Number(bill.discount) || 0;
        setDiscountInput(String(discount));
        setPaymentMethod("cash");
        setPaymentError(null);

        const subtotal = Number(bill.subtotal) || 0;
        const total = Math.max(0, subtotal - discount);
        const balance = Math.max(0, total - (Number(bill.amount_paid) || 0));
        setPaymentAmount(balance.toString());
        setShowPaymentModal(true);
    };

    // Balance that would remain if this discount were applied to the
    // currently selected bill. Extra charges are added in Adjust Bill, so
    // this modal only ever shows the bill's saved charges.
    const balanceWithDiscount = (discountValue, bill = selectedBill) => {
        if (!bill) return 0;
        const total = Math.max(
            0,
            (Number(bill.subtotal) || 0) - (Number(discountValue) || 0)
        );
        return Math.max(0, total - (Number(bill.amount_paid) || 0));
    };

    const changeDiscount = (value) => {
        setDiscountInput(value);
        setPaymentAmount(String(balanceWithDiscount(value)));
    };

    const handleRecordPayment = (e) => {
        e.preventDefault();
        setPaymentError(null);

        setProcessing(true);

        router.post(
            route("billing.pay", selectedBill.id),
            {
                amount: Number(paymentAmount) || 0,
                discount: Number(discountInput) || 0,
                payment_method: paymentMethod,
            },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setShowPaymentModal(false);
                    setProcessing(false);
                },
                onError: (errs) => {
                    setPaymentError(
                        errs.amount ||
                            errs.discount ||
                            errs.message ||
                            Object.values(errs)[0] ||
                            "An error occurred."
                    );
                    setProcessing(false);
                },
            }
        );
    };

    // Live calculation for the modal
    const baseSubtotal = Number(selectedBill?.subtotal) || 0;
    const currentDiscount = Math.max(0, parseFloat(discountInput) || 0);
    const newSubtotal = baseSubtotal;
    const newTotalAmount = Math.max(0, newSubtotal - currentDiscount);
    const newBalance = Math.max(
        0,
        newTotalAmount - (selectedBill?.amount_paid || 0)
    );
    const finalBalanceAfterPayment = Math.max(
        0,
        newBalance - (parseFloat(paymentAmount) || 0)
    );

    // Services offered for extra charges in Add Payment: the appointment's
    // booked services plus any services added to this bill via Adjust Bill
    // (which were never on the appointment), de-duplicated by service.
    const paymentServices = (() => {
        const booked = (selectedBill?.appointment_services || []).map(
            (service) => ({ ...service, isAdded: false })
        );
        const bookedIds = new Set(booked.map((s) => Number(s.id)));
        const added = [];

        (selectedBill?.items || [])
            .filter((item) => item.is_added_service)
            .forEach((item) => {
                const serviceId = Number(item.service_id);

                if (
                    !bookedIds.has(serviceId) &&
                    !added.some((s) => Number(s.id) === serviceId)
                ) {
                    added.push({
                        id: item.service_id,
                        name: item.name,
                        price: item.unit_price,
                        note: null,
                        isAdded: true,
                    });
                }
            });

        return [...booked, ...added];
    })();

    /* ── Adjust bill (line item pricing) ─────────────────────────── */
    const openAdjust = (bill) => {
        setSelectedBill(bill);
        setAdjustItems(
            (bill.items || []).map((item) => ({
                id: item.item_id,
                service_id: item.service_id,
                name: item.name,
                description: item.description || null,
                qty: Number(item.qty) || 1,
                pricing_type: item.pricing_type || "fixed",
                unit_price: Number(item.unit_price) || 0,
                isAddedService: !!item.is_added_service,
                pendingDelete: false,
            }))
        );
        setAdjustError(null);
        setNewServiceId("");
        setAdjustExtraCharges([]);
        setShowAdjustModal(true);
    };

    const removeAdjustItem = (index) => {
        setAdjustItems((prev) => prev.filter((_, i) => i !== index));
    };

    // Mark/unmark a previously added (persisted) service for deletion when
    // the adjustments are saved.
    const togglePendingDelete = (index) => {
        setAdjustItems((prev) =>
            prev.map((item, i) =>
                i === index
                    ? { ...item, pendingDelete: !item.pendingDelete }
                    : item
            )
        );
    };

    // Queue a newly performed service as a new line on this bill, instead of
    // forcing a separate appointment for work already done at the visit.
    const addNewAdjustService = () => {
        const service = services.find(
            (s) => String(s.id) === String(newServiceId)
        );

        if (!service) return;

        setAdjustItems((prev) => [
            ...prev,
            {
                id: null,
                tempId: `new-${Date.now()}-${prev.length}`,
                isNew: true,
                service_id: service.id,
                name: service.name,
                description: null,
                qty: 1,
                pricing_type: service.pricing_type || "fixed",
                unit_price: Number(service.price) || 0,
            },
        ]);
        setNewServiceId("");
    };

    const addAdjustExtraCharge = (serviceId) => {
        setAdjustExtraCharges((prev) => [
            ...prev,
            { service_id: serviceId, description: "", amount: "" },
        ]);
    };

    const updateAdjustExtraCharge = (index, patch) => {
        setAdjustExtraCharges((prev) =>
            prev.map((charge, i) =>
                i === index ? { ...charge, ...patch } : charge
            )
        );
    };

    const removeAdjustExtraCharge = (index) => {
        setAdjustExtraCharges((prev) =>
            prev.filter((_, i) => i !== index)
        );
    };

    const setAdjustPrice = (index, value) => {
        setAdjustItems((prev) =>
            prev.map((item, i) =>
                i === index ? { ...item, unit_price: value } : item
            )
        );
    };

    // Group bill lines by service so extra charges sit inside the same card
    // as the service they belong to.
    const adjustGroups = (() => {
        const groups = [];
        const byService = new Map();

        adjustItems.forEach((item, index) => {
            const key = String(item.service_id ?? `item-${index}`);

            if (!byService.has(key)) {
                const group = {
                    key,
                    name: item.name,
                    baseItems: [],
                    extras: [],
                };
                byService.set(key, group);
                groups.push(group);
            }

            const entry = { ...item, index };

            if (item.description) {
                byService.get(key).extras.push(entry);
            } else {
                byService.get(key).baseItems.push(entry);
            }
        });

        return groups;
    })();

    const renderAdjustLine = (item, isExtra = false) => {
        const isFixed = !isExtra && item.pricing_type !== "variable";
        const locked = isFixed;

        return (
            <div
                key={item.id ?? item.tempId ?? item.index}
                className={`flex flex-wrap items-center justify-between gap-4 ${
                    item.pendingDelete ? "opacity-50" : ""
                }`}
            >
                <div className="min-w-0 flex-1">
                    <p
                        className={`${
                            isExtra
                                ? "text-[13px] font-medium text-clinic-ink"
                                : "text-[14px] font-semibold text-clinic-ink"
                        } ${item.pendingDelete ? "line-through" : ""}`}
                    >
                        {isExtra ? item.description : item.name}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                        {isExtra ? (
                            <span className="rounded-full bg-[#fdf1e1] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#a5620d]">
                                Extra charge
                            </span>
                        ) : (
                            <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                                    isFixed
                                        ? "bg-[#eaf0fb] text-clinic-blue"
                                        : "bg-[#e6f6f2] text-[#1f7a63]"
                                }`}
                            >
                                {isFixed ? "Fixed" : "Variable"}
                            </span>
                        )}
                        {item.isNew && (
                            <span className="rounded-full bg-[#e6f6f2] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#1f7a63]">
                                New service
                            </span>
                        )}
                        {locked && (
                            <span className="inline-flex items-center gap-1 text-[12px] font-medium text-slate-400">
                                <Lock className="h-3 w-3" />
                                Fixed price
                            </span>
                        )}
                    </div>
                </div>

                <div className="flex items-center gap-4">
                    <div className="relative">
                        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] text-slate-400">
                            ₱
                        </span>
                        <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={item.unit_price}
                            disabled={locked || item.pendingDelete || adjustProcessing}
                            onChange={(e) =>
                                setAdjustPrice(item.index, e.target.value)
                            }
                            className={`w-32 rounded-xl border px-3 py-2 pl-7 text-right text-[14px] font-medium focus:outline-none focus:ring-2 ${
                                locked
                                    ? "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-500"
                                    : "border-clinic-line bg-white text-clinic-ink focus:border-clinic-blue focus:ring-clinic-blue/15"
                            }`}
                        />
                    </div>
                    <span className="w-24 text-right text-[14px] font-semibold text-clinic-ink">
                        ₱
                        {(
                            (Number(item.unit_price) || 0) * item.qty
                        ).toLocaleString(undefined, {
                            minimumFractionDigits: 2,
                        })}
                    </span>
                    {item.isNew && (
                        <button
                            type="button"
                            onClick={() => removeAdjustItem(item.index)}
                            disabled={adjustProcessing}
                            className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-red-600 disabled:opacity-50"
                            aria-label={`Remove ${item.name}`}
                        >
                            <Trash2 className="h-4 w-4" />
                        </button>
                    )}
                    {!item.isNew && !item.pendingDelete && (
                        <button
                            type="button"
                            onClick={() => togglePendingDelete(item.index)}
                            disabled={adjustProcessing}
                            className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-red-600 disabled:opacity-50"
                            aria-label={`Delete ${item.name}`}
                            title="Delete this service when adjustments are saved"
                        >
                            <Trash2 className="h-4 w-4" />
                        </button>
                    )}
                    {item.pendingDelete && (
                        <button
                            type="button"
                            onClick={() => togglePendingDelete(item.index)}
                            disabled={adjustProcessing}
                            className="rounded-lg px-2.5 py-1.5 text-[12px] font-semibold text-clinic-blue transition hover:bg-slate-100 disabled:opacity-50"
                        >
                            Undo delete
                        </button>
                    )}
                </div>
            </div>
        );
    };

    const adjustSubtotal =
        adjustItems
            .filter((item) => !item.pendingDelete)
            .reduce(
                (sum, item) => sum + (Number(item.unit_price) || 0) * item.qty,
                0
            ) +
        adjustExtraCharges.reduce(
            (sum, charge) => sum + (Number(charge.amount) || 0),
            0
        );
    const adjustDiscount = Number(selectedBill?.discount) || 0;
    const adjustTotal = Math.max(0, adjustSubtotal - adjustDiscount);
    const adjustPaid = Number(selectedBill?.amount_paid) || 0;
    const adjustBalance = Math.max(0, adjustTotal - adjustPaid);

    const saveAdjust = () => {
        if (!selectedBill) return;

        const preparedExtraCharges = adjustExtraCharges
            .filter(
                (charge) =>
                    (charge.description || "").trim() !== "" ||
                    (Number(charge.amount) || 0) > 0
            )
            .map((charge) => ({
                service_id: Number(charge.service_id),
                description: (charge.description || "").trim(),
                amount: Number(charge.amount) || 0,
            }));

        if (
            preparedExtraCharges.some(
                (charge) => !charge.description || charge.amount <= 0
            )
        ) {
            setAdjustError(
                "Each extra charge needs a description and an amount greater than zero."
            );
            return;
        }

        setAdjustProcessing(true);
        setAdjustError(null);

        router.put(
            route("billing.items", selectedBill.id),
            {
                items: adjustItems
                    .filter((item) => !item.isNew && !item.pendingDelete)
                    .map((item) => ({
                        id: item.id,
                        unit_price: Number(item.unit_price) || 0,
                    })),
                deleted_item_ids: adjustItems
                    .filter((item) => !item.isNew && item.pendingDelete)
                    .map((item) => item.id),
                new_items: adjustItems
                    .filter((item) => item.isNew)
                    .map((item) => ({
                        service_id: item.service_id,
                        quantity: 1,
                        unit_price: Number(item.unit_price) || 0,
                    })),
                extra_charges: preparedExtraCharges,
            },
            {
                preserveScroll: true,
                onSuccess: (page) => {
                    // Refresh the selected bill so its "Last Updated" shows
                    // this adjustment instead of the pre-save timestamp.
                    const refreshed = (page?.props?.bills || []).find(
                        (b) => b.id === selectedBill.id
                    );
                    if (refreshed) setSelectedBill(refreshed);
                    setShowAdjustModal(false);
                    setAdjustProcessing(false);
                },
                onError: (errs) => {
                    const nestedNewItemError = Object.entries(errs).find(
                        ([key]) =>
                            key.startsWith("new_items") ||
                            key.startsWith("deleted_item_ids")
                    )?.[1];

                    setAdjustError(
                        errs.items ||
                            nestedNewItemError ||
                            errs.message ||
                            "Unable to update the bill. Please try again."
                    );
                    setAdjustProcessing(false);
                },
            }
        );
    };

    const submitAdjust = (e) => {
        e.preventDefault();

        if (!adjustItems.length) {
            setAdjustError("This bill has no line items to adjust.");
            return;
        }

        saveAdjust();
    };

    return (
        <ClinicLayout>
            <Head title="Billing & Payments" />

            <div className="mx-auto w-full max-w-[1600px] px-5 py-10 lg:px-16">
                {/* Header */}
                <div className="pb-8 flex justify-between items-end">
                    <div>
                        <p className="text-[13px] font-semibold uppercase tracking-[0.18em] text-clinic-accent">Financials</p>
                        <h1 className="mt-3 text-[2.75rem] font-semibold leading-tight tracking-[-0.02em] text-clinic-ink">Billing & Payments</h1>
                    </div>
                </div>

                {flash.success && (
                    <div className="mb-6 rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-3.5 text-[14px] text-emerald-800">
                        {flash.success}
                    </div>
                )}

                {/* Card */}
                <div className="rounded-2xl border border-clinic-line bg-white shadow-[0_1px_2px_rgba(15,31,51,0.04)]">
                    
                    {/* Toolbar */}
                    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-clinic-line px-7 py-5">
                        <div className="relative w-full max-w-md">
                            <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder="Search patient name..."
                                className="w-full rounded-xl border border-clinic-line bg-white py-2.5 pl-11 pr-4 text-[14px] text-clinic-ink placeholder:text-slate-400 focus:border-clinic-blue focus:outline-none focus:ring-2 focus:ring-clinic-blue/15"
                            />
                        </div>

                        <div className="inline-flex items-center gap-1 rounded-xl border border-clinic-line bg-slate-50 p-1">
                            {FILTERS.map((f) => {
                                const active = activeTab === f.key;
                                return (
                                    <button
                                        key={f.key}
                                        type="button"
                                        onClick={() => setActiveTab(f.key)}
                                        className={`rounded-lg px-4 py-1.5 text-[13px] font-semibold transition ${
                                            active ? "bg-white text-clinic-ink shadow-sm" : "text-slate-500 hover:text-clinic-ink"
                                        }`}
                                    >
                                        {f.label}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* Table */}
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="border-b border-clinic-line text-[12px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                                    <th className="px-7 py-4">Patient</th>
                                    <th className="px-7 py-4">Contact</th>
                                    <th className="px-7 py-4 text-center">Billing Date</th>
                                    <th className="px-7 py-4 text-right">Total Amount</th>
                                    <th className="px-7 py-4 text-right">Amount Paid</th>
                                    <th className="px-7 py-4 text-right">Balance</th>
                                    <th className="px-7 py-4 text-center">Payment Status</th>
                                    <th className="px-7 py-4 text-center">Action</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[#edf0f4]">
                                {filteredBills.map((bill) => (
                                    <tr key={bill.id} className="transition-colors hover:bg-slate-50/70">
                                        <td className="px-7 py-5">
                                            <p className="text-[15px] font-semibold text-clinic-ink">{bill.patient_name}</p>
                                            <p className="text-[13px] text-slate-500">{bill.service || "Consultation"}</p>
                                            {bill.is_cancelled && (
                                                <span className="mt-1.5 inline-flex whitespace-nowrap rounded-full bg-[#fbe5e5] px-2 py-0.5 text-[11px] font-semibold leading-4 text-[#c14848]">
                                                    Cancelled appointment
                                                </span>
                                            )}
                                        </td>
                                        <td className="whitespace-nowrap px-7 py-5 text-[13px] text-slate-600">
                                            {bill.patient_phone || "—"}
                                        </td>
                                        <td className="px-7 py-5 text-center text-[14px] text-slate-600">
                                            {formatDate(bill.billing_date)}
                                        </td>
                                        <td className="px-7 py-5 text-right text-[14px] font-semibold text-clinic-ink">
                                            ₱{Number(bill.total_amount).toLocaleString(undefined, {minimumFractionDigits: 2})}
                                            {bill.discount > 0 && (
                                                <span className="block text-[11px] font-medium text-slate-400">
                                                    ₱{Number(bill.discount).toLocaleString()} discount
                                                </span>
                                            )}
                                        </td>
                                        <td className="px-7 py-5 text-right text-[14px] text-slate-600">
                                            ₱{Number(bill.amount_paid).toLocaleString(undefined, {minimumFractionDigits: 2})}
                                        </td>
                                        <td className={`px-7 py-5 text-right text-[14px] font-semibold ${(bill.is_cancelled ? 0 : bill.balance) > 0 ? 'text-[#c14848]' : 'text-[#1f7a63]'}`}>
                                            ₱{Number(bill.is_cancelled ? 0 : bill.balance).toLocaleString(undefined, {minimumFractionDigits: 2})}
                                        </td>
                                        <td className="px-7 py-5 text-center">
                                            {getStatusPill(getBillStatus(bill))}
                                        </td>
                                        <td className="px-7 py-5 text-center">
                                            <div className="flex min-w-max items-center justify-center gap-2">
                                                <button
                                                    onClick={() => openView(bill)}
                                                    className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-clinic-line bg-white px-4 text-[13px] font-semibold text-clinic-ink transition hover:border-clinic-blue hover:bg-slate-50"
                                                >
                                                    View <ChevronRight className="h-4 w-4" />
                                                </button>
                                                {!bill.is_cancelled && getBillStatus(bill) !== "paid" && bill.items?.length > 0 && (
                                                    <button
                                                        onClick={() => openAdjust(bill)}
                                                        className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-clinic-line bg-white px-4 text-[13px] font-semibold text-clinic-ink transition hover:border-clinic-blue hover:bg-slate-50"
                                                    >
                                                        <Pencil className="h-3.5 w-3.5" />
                                                        Adjust bill
                                                    </button>
                                                )}
                                                {!bill.is_cancelled && bill.balance > 0 && (
                                                    <button
                                                        onClick={() => openPayment(bill)}
                                                        className="inline-flex h-10 shrink-0 items-center justify-center whitespace-nowrap rounded-xl border border-orange-200 bg-[#fdf1e1] px-4 text-[13px] font-semibold text-[#a5620d] transition hover:bg-[#fcefd7]"
                                                    >
                                                        Add payment
                                                    </button>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>

            {/* VIEW BILL MODAL */}
            <Modal 
                show={showViewModal} 
                onClose={() => setShowViewModal(false)} 
                maxWidth="2xl"
                closeable={false} 
            >
                {selectedBill && (
                    <div className="flex flex-col">
                        <div className="flex items-start justify-between border-b border-clinic-line px-8 py-6">
                            <div className="flex items-start gap-4">
                                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#eaf0fb] text-clinic-blue">
                                    <FileText className="h-6 w-6" />
                                </span>
                                <div>
                                    <h2 className="text-[20px] font-semibold text-clinic-ink">
                                        Bill #{selectedBill.id.toString().padStart(4, '0')}
                                    </h2>
                                    <p className="mt-1 text-[14px] text-slate-500">
                                        Billing record for {selectedBill.patient_name}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowViewModal(false)}
                                className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                            >
                                <X className="h-5 w-5" />
                            </button>
                        </div>

                        <div className="flex items-center justify-between border-b border-clinic-line px-8 py-6 bg-slate-50/50">
                            <div>
                                <h3 className="text-[18px] font-semibold text-clinic-ink">{selectedBill.patient_name}</h3>
                                <p className="text-[14px] text-slate-500">{selectedBill.service || "Consultation"}</p>
                                <p className="mt-1 text-[13px] text-slate-500">
                                    {selectedBill.patient_phone
                                        ? `Contact: ${selectedBill.patient_phone}`
                                        : "No contact number"}
                                </p>
                            </div>
                            <div className="flex items-center gap-2">
                                {selectedBill.is_cancelled && (
                                    <span className="inline-flex whitespace-nowrap rounded-full bg-[#fbe5e5] px-3 py-1 text-[12px] font-semibold text-[#c14848]">
                                        Cancelled appointment
                                    </span>
                                )}
                                {getStatusPill(getBillStatus(selectedBill))}
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-8 px-8 py-7">
                            <div>
                                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">Patient ID</p>
                                <p className="text-[14px] font-semibold text-clinic-ink">#{selectedBill.patient_id ?? selectedBill.id}</p>
                            </div>
                            <div>
                                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">Appointment ID</p>
                                <p className="text-[14px] font-semibold text-clinic-ink">#{selectedBill.appointment_id ?? selectedBill.id}</p>
                            </div>
                            <div>
                                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">Billing Date</p>
                                <p className="text-[14px] font-semibold text-clinic-ink">{formatDate(selectedBill.billing_date)}</p>
                            </div>
                            <div>
                                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">Last Updated</p>
                                <p className="text-[14px] font-semibold text-clinic-ink">
                                    {formatDateTime(selectedBill.updated_at || selectedBill.billing_date)}
                                </p>
                            </div>
                        </div>

                        <div className="mx-8 border-t border-dashed border-slate-200"></div>

                        <div className="px-8 py-7">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-4">Payment Breakdown</p>
                            
                            <div className="space-y-4 text-[14px]">
                                {(selectedBill.items || [])
                                    .filter((item) => !item.description)
                                    .map((item, idx) => {
                                    const teeth = Array.isArray(item.teeth)
                                        ? [...item.teeth]
                                              .map(Number)
                                              .sort((a, b) => a - b)
                                        : [];

                                    return (
                                        <div
                                            key={item.item_id ?? idx}
                                            className="flex justify-between gap-4 text-slate-600"
                                        >
                                            <div className="min-w-0">
                                                <span className="flex flex-wrap items-center gap-2">
                                                    {item.qty > 1 ? `${item.qty}x ` : ""}
                                                    {item.name}
                                                    <span
                                                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                                                            item.pricing_type === "variable"
                                                                ? "bg-[#e6f6f2] text-[#1f7a63]"
                                                                : "bg-[#eaf0fb] text-clinic-blue"
                                                        }`}
                                                    >
                                                        {item.pricing_type === "variable"
                                                            ? "Variable"
                                                            : "Fixed"}
                                                    </span>
                                                </span>
                                                {teeth.length > 0 && (
                                                    <div className="mt-1 flex flex-wrap items-center gap-1">
                                                        <span className="text-[12px] text-slate-400">
                                                            Tooth extracted:
                                                        </span>
                                                        {teeth.map((tooth) => (
                                                            <span
                                                                key={tooth}
                                                                className="rounded-md bg-[#eaf0fb] px-1.5 py-0.5 text-[11px] font-semibold text-clinic-blue"
                                                            >
                                                                {tooth}
                                                            </span>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                            <span className="shrink-0 font-semibold text-clinic-ink">
                                                ₱{Number(item.subtotal ?? item.qty * item.unit_price).toLocaleString(undefined, {minimumFractionDigits: 2})}
                                            </span>
                                        </div>
                                    );
                                })}

                                {selectedBill.items?.some((item) => item.description) && (
                                    <div className="rounded-xl border border-[#f2e3c9] bg-[#fdf9f3] p-3.5">
                                        <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#a5620d]">
                                            Extra charges
                                        </p>
                                        <div className="space-y-2">
                                            {selectedBill.items
                                                .filter((item) => item.description)
                                                .map((item, idx) => (
                                                    <div
                                                        key={`extra-${item.item_id ?? idx}`}
                                                        className="flex justify-between gap-4"
                                                    >
                                                        <div className="min-w-0">
                                                            <p className="text-[13px] font-medium text-clinic-ink">
                                                                {item.description}
                                                            </p>
                                                            <p className="text-[11px] text-slate-400">
                                                                {item.name}
                                                            </p>
                                                        </div>
                                                        <span className="shrink-0 font-semibold text-clinic-ink">
                                                            ₱{Number(item.subtotal ?? item.qty * item.unit_price).toLocaleString(undefined, {minimumFractionDigits: 2})}
                                                        </span>
                                                    </div>
                                                ))}
                                        </div>
                                    </div>
                                )}

                                <div className="border-t border-dashed border-slate-200 my-2 pt-2"></div>
                                
                                <div className="flex justify-between text-slate-600">
                                    <span>Subtotal</span>
                                    <span className="font-semibold text-clinic-ink">
                                        ₱{Number(selectedBill.subtotal).toLocaleString(undefined, {minimumFractionDigits: 2})}
                                    </span>
                                </div>
                                <div className="flex justify-between text-slate-600">
                                    <span>Discount</span>
                                    <span className="font-semibold text-[#c14848]">
                                        - ₱{Number(selectedBill.discount).toLocaleString(undefined, {minimumFractionDigits: 2})}
                                    </span>
                                </div>
                                
                                <div className="pt-2">
                                    <div className="flex justify-between text-[15px] font-bold text-clinic-ink mb-4">
                                        <span>Total amount</span>
                                        <span>₱{Number(selectedBill.total_amount).toLocaleString(undefined, {minimumFractionDigits: 2})}</span>
                                    </div>
                                    <div className="flex justify-between text-[14px] text-slate-600">
                                        <span>Amount paid</span>
                                        <span className="font-semibold text-clinic-ink">
                                            ₱{Number(selectedBill.amount_paid).toLocaleString(undefined, {minimumFractionDigits: 2})}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="mx-8 mb-4 rounded-xl bg-[#fdf1e1] p-4 flex justify-between items-center">
                            <span className="text-[14px] font-semibold text-[#a5620d]">
                                {selectedBill.is_cancelled ? "Bill voided — no balance due" : "Balance due"}
                            </span>
                            <span className="text-[20px] font-bold text-[#a5620d]">
                                ₱{Number(selectedBill.is_cancelled ? 0 : selectedBill.balance).toLocaleString(undefined, {minimumFractionDigits: 2})}
                            </span>
                        </div>

                        {(selectedBill.payments || []).length > 0 && (
                            <div className="px-8 pb-6">
                                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-3">
                                    Payments
                                </p>
                                <div className="space-y-2">
                                    {selectedBill.payments.map((payment) => {
                                        // One printable receipt per bill, on
                                        // its final payment row only.
                                        const finalPaymentId = Math.max(
                                            ...selectedBill.payments.map((p) => Number(p.id))
                                        );
                                        const canPrintReceipt =
                                            getBillStatus(selectedBill) === "paid" &&
                                            Number(payment.id) === finalPaymentId;

                                        return (
                                            <div
                                                key={payment.id}
                                                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-clinic-line px-4 py-3"
                                            >
                                                <div>
                                                    <p className="text-[13px] font-medium text-clinic-ink">
                                                        {formatDate(payment.payment_date)}
                                                    </p>
                                                    <p className="text-[12px] text-slate-400">
                                                        {payment.payment_method || "—"}
                                                    </p>
                                                </div>
                                                <span className="text-[13px] font-semibold text-clinic-ink">
                                                    ₱{Number(payment.amount).toLocaleString(undefined, {minimumFractionDigits: 2})}
                                                </span>
                                                {canPrintReceipt && (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            openReceipt(payment.id)
                                                        }
                                                        className="inline-flex items-center gap-1.5 rounded-lg border border-clinic-line bg-white px-3 py-1.5 text-[12px] font-semibold text-clinic-ink transition hover:border-clinic-blue hover:bg-slate-50"
                                                    >
                                                        <FileText className="h-3.5 w-3.5" />
                                                        Print receipt
                                                    </button>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                                {getBillStatus(selectedBill) !== "paid" && (
                                    <p className="mt-2 text-[12px] text-slate-400">
                                        {selectedBill.is_cancelled
                                            ? "Receipts are not issued for a cancelled appointment."
                                            : "Receipts become available once this bill is fully paid."}
                                    </p>
                                )}
                            </div>
                        )}

                        <div className="px-8 pb-6 flex justify-between items-center">
                            <p className="text-[11px] text-slate-400">Record created {formatDate(selectedBill.billing_date)}</p>
                            <button
                                type="button"
                                onClick={() => setShowViewModal(false)}
                                className="rounded-xl border border-clinic-line bg-white px-6 py-2.5 text-[14px] font-semibold text-clinic-ink transition hover:bg-slate-50"
                            >
                                Close
                            </button>
                        </div>
                    </div>
                )}
            </Modal>

            {/* RECEIPT MODAL */}
            <Modal
                show={showReceiptModal}
                onClose={() => setShowReceiptModal(false)}
                maxWidth="3xl"
                closeable={false}
            >
                <div className="flex max-h-[90vh] flex-col">
                    <div className="overflow-y-auto">
                        {receiptLoading && (
                            <p className="px-8 py-16 text-center text-[14px] text-slate-500">
                                Loading receipt…
                            </p>
                        )}

                        {!receiptLoading && receiptError && (
                            <div className="m-8 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] font-medium text-red-700">
                                {receiptError}
                            </div>
                        )}

                        {!receiptLoading && !receiptError && receiptPayload && (
                            <div id="receipt-print-sheet" className="relative overflow-hidden bg-white p-6 sm:p-8">
                                <div className="relative">
                                    <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-clinic-navy pb-5">
                                        <div>
                                            <p className="text-[12px] font-bold uppercase tracking-[0.18em] text-clinic-navy">
                                                {receiptPayload.clinic.name}
                                            </p>
                                            <p className="mt-1 text-[12px] text-slate-500">
                                                Payment receipt
                                            </p>
                                        </div>
                                        <div>
                                            <h2 className="text-[28px] font-semibold leading-tight tracking-[-0.02em] text-clinic-ink">
                                                Receipt
                                            </h2>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-2 gap-4 border-b border-clinic-line py-5 sm:grid-cols-4">
                                        <div>
                                            <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-400">Receipt number</p>
                                            <p className="mt-1 break-words font-semibold text-clinic-ink">{receiptPayload.receipt_number}</p>
                                        </div>
                                        <div>
                                            <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-400">Bill number</p>
                                            <p className="mt-1 font-semibold text-clinic-ink">#{receiptPayload.bill.number}</p>
                                        </div>
                                        <div>
                                            <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-400">Billing date</p>
                                            <p className="mt-1 font-semibold text-clinic-ink">{receiptPayload.bill.billing_date}</p>
                                        </div>
                                        <div>
                                            <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-400">Issued</p>
                                            <p className="mt-1 font-semibold text-clinic-ink">
                                                {new Date(receiptPayload.issued_at).toLocaleString("en-US", {
                                                    month: "short",
                                                    day: "numeric",
                                                    year: "numeric",
                                                    hour: "numeric",
                                                    minute: "2-digit",
                                                })}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="grid gap-6 border-b border-clinic-line py-5 sm:grid-cols-2">
                                        <div>
                                            <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-400">Received from</p>
                                            <p className="mt-1 font-semibold text-clinic-ink">{receiptPayload.patient.name}</p>
                                            {receiptPayload.patient.phone && (
                                                <p className="text-slate-500">{receiptPayload.patient.phone}</p>
                                            )}
                                        </div>
                                        <div>
                                            <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-400">Clinic</p>
                                            <p className="mt-1 font-semibold text-clinic-ink">{receiptPayload.clinic.name}</p>
                                            {receiptPayload.clinic.address && (
                                                <p className="text-slate-500">{receiptPayload.clinic.address}</p>
                                            )}
                                            {receiptPayload.clinic.phone && (
                                                <p className="text-slate-500">{receiptPayload.clinic.phone}</p>
                                            )}
                                            {receiptPayload.clinic.email && (
                                                <p className="text-slate-500">{receiptPayload.clinic.email}</p>
                                            )}
                                        </div>
                                    </div>

                                    <div className="mt-6 overflow-x-auto">
                                        <table className="w-full min-w-[520px] border-collapse text-left">
                                            <thead>
                                                <tr className="border-b border-slate-300 text-[10.5px] font-bold uppercase tracking-[0.1em] text-slate-400">
                                                    <th className="pb-2 pr-3 font-bold">Service</th>
                                                    <th className="pb-2 pr-3 font-bold">Description</th>
                                                    <th className="pb-2 pr-3 text-right font-bold">Qty</th>
                                                    <th className="pb-2 pr-3 text-right font-bold">Unit price</th>
                                                    <th className="pb-2 text-right font-bold">Subtotal</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {(receiptPayload.items || []).map((item, idx) => (
                                                    <tr key={idx} className="border-b border-clinic-line align-top">
                                                        <td className="py-2.5 pr-3">
                                                            <span className="font-semibold text-clinic-ink">{item.name}</span>
                                                            {item.teeth?.length > 0 && (
                                                                <span className="block text-[12px] text-slate-500">
                                                                    Tooth {item.teeth.join(", ")}
                                                                </span>
                                                            )}
                                                        </td>
                                                        <td className="py-2.5 pr-3 text-slate-600">{item.description || "—"}</td>
                                                        <td className="py-2.5 pr-3 text-right text-slate-600">{item.quantity}</td>
                                                        <td className="py-2.5 pr-3 text-right text-slate-600">{formatPeso(item.unit_price)}</td>
                                                        <td className="py-2.5 text-right font-medium text-clinic-ink">{formatPeso(item.subtotal)}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>

                                    <div className="ml-auto mt-5 w-full max-w-[320px] border-t border-clinic-line pt-2 text-[13px]">
                                        <div className="flex justify-between py-1 text-slate-600">
                                            <span>Subtotal</span>
                                            <span>{formatPeso(receiptPayload.bill.subtotal)}</span>
                                        </div>
                                        <div className="flex justify-between py-1 text-slate-600">
                                            <span>Discount</span>
                                            <span>{formatPeso(receiptPayload.bill.discount)}</span>
                                        </div>
                                        <div className="mt-1 flex justify-between border-t border-slate-300 pt-2.5 text-[15px] font-bold text-clinic-ink">
                                            <span>Total</span>
                                            <span>{formatPeso(receiptPayload.bill.total)}</span>
                                        </div>
                                    </div>

                                    <div className="mt-8 rounded-xl border border-clinic-line bg-slate-50 p-4 text-[13px]">
                                        <h3 className="mb-2 text-[15px] font-semibold text-clinic-ink">Payment received</h3>
                                        <div className="flex justify-between gap-4 py-0.5">
                                            <span className="text-slate-500">Date</span>
                                            <span className="text-clinic-ink">{receiptPayload.payment.date}</span>
                                        </div>
                                        <div className="flex justify-between gap-4 py-0.5">
                                            <span className="text-slate-500">Method</span>
                                            <span className="text-clinic-ink">{receiptPayload.payment.method || "Not recorded"}</span>
                                        </div>
                                        <div className="flex justify-between gap-4 py-0.5">
                                            <span className="text-slate-500">Amount for this payment</span>
                                            <span className="font-semibold text-clinic-ink">{formatPeso(receiptPayload.payment.amount)}</span>
                                        </div>
                                        <div className="flex justify-between gap-4 py-0.5">
                                            <span className="text-slate-500">Total paid on this bill</span>
                                            <span className="text-clinic-ink">{formatPeso(receiptPayload.bill.amount_paid)}</span>
                                        </div>
                                        <div className="flex justify-between gap-4 py-0.5">
                                            <span className="text-slate-500">Balance after this payment</span>
                                            <span className="font-semibold text-clinic-ink">{formatPeso(receiptPayload.bill.balance)}</span>
                                        </div>
                                        <div className="flex justify-between gap-4 py-0.5">
                                            <span className="text-slate-500">Bill status at this payment</span>
                                            <span className="text-clinic-ink">{receiptPayload.bill.status}</span>
                                        </div>
                                    </div>

                                    {(receiptPayload.payment_history?.length || 0) > 1 && (
                                        <div className="mt-8">
                                            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                                Payment history
                                            </h3>
                                            <table className="mt-3 w-full text-left text-[12.5px]">
                                                <thead>
                                                    <tr className="border-b border-clinic-line text-slate-400">
                                                        <th className="py-2 pr-3 font-semibold">Date</th>
                                                        <th className="py-2 pr-3 font-semibold">Method</th>
                                                        <th className="py-2 pr-3 text-right font-semibold">Amount</th>
                                                        <th className="py-2 pr-3 text-right font-semibold">Cumulative paid</th>
                                                        <th className="py-2 text-right font-semibold">Balance after</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {receiptPayload.payment_history.map((row, i) => (
                                                        <tr key={i} className="border-b border-slate-100 text-clinic-ink">
                                                            <td className="py-2 pr-3">{row.date}</td>
                                                            <td className="py-2 pr-3">{row.method || "Not recorded"}</td>
                                                            <td className="py-2 pr-3 text-right">{formatPeso(row.amount)}</td>
                                                            <td className="py-2 pr-3 text-right">{formatPeso(row.cumulative_paid)}</td>
                                                            <td className="py-2 text-right">{formatPeso(row.balance_after)}</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    )}

                                    <p className="mt-8 border-t border-clinic-line pt-4 text-[11.5px] text-slate-400">
                                        This receipt was system-generated by {receiptPayload.clinic.name} and captures the bill
                                        exactly as it was when the payment above was recorded. Please contact the clinic if anything
                                        here looks incorrect.
                                    </p>
                                </div>
                            </div>
                        )}
                    </div>

                    <div className="flex items-center justify-between gap-3 border-t border-clinic-line px-6 py-4">
                        <button
                            type="button"
                            onClick={() => setShowReceiptModal(false)}
                            className="rounded-xl border border-clinic-line bg-white px-5 py-2.5 text-[14px] font-semibold text-clinic-ink transition hover:bg-slate-50"
                        >
                            Close
                        </button>
                        <button
                            type="button"
                            onClick={printReceipt}
                            disabled={!receiptPayload || receiptLoading}
                            className="inline-flex items-center gap-2 rounded-xl bg-clinic-navy px-5 py-2.5 text-[14px] font-semibold text-white shadow-sm transition hover:bg-[#0f3a5c] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            <FileText className="h-4 w-4" />
                            Download / Print
                        </button>
                    </div>
                </div>
            </Modal>

            <Modal 
                show={showPaymentModal} 
                onClose={() => setShowPaymentModal(false)} 
                maxWidth="xl"
                closeable={false}
            >
                {selectedBill && (
                    <form onSubmit={handleRecordPayment} className="flex flex-col">
                        <div className="flex items-start justify-between border-b border-clinic-line px-8 py-6">
                            <div className="flex items-start gap-4">
                                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#eaf0fb] text-clinic-blue">
                                    <CreditCard className="h-6 w-6" />
                                </span>
                                <div>
                                    <h2 className="text-[20px] font-semibold text-clinic-ink">Record payment</h2>
                                    <p className="mt-1 text-[14px] text-slate-500">
                                        Bill #{selectedBill.id.toString().padStart(4, '0')} · {selectedBill.patient_name}
                                    </p>
                                </div>
                            </div>
                            <button type="button" onClick={() => setShowPaymentModal(false)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100">
                                <X className="h-5 w-5" />
                            </button>
                        </div>

                        <div className="max-h-[60vh] space-y-5 overflow-y-auto px-8 py-6">
                            {/* Services availed */}
                            <div>
                                <div className="mb-2 flex items-center justify-between">
                                    <label className="text-[13px] font-semibold text-clinic-ink">
                                        Services availed
                                    </label>
                                    <span className="text-[12px] text-slate-400">
                                        {paymentServices.length} service(s)
                                    </span>
                                </div>

                                <div className="space-y-3">
                                    {paymentServices.map((service) => {
                                        const savedCharges = (
                                            selectedBill.items || []
                                        ).filter(
                                            (item) =>
                                                item.description &&
                                                Number(item.service_id) ===
                                                    Number(service.id)
                                        );

                                        return (
                                            <div
                                                key={service.id}
                                                className="rounded-xl border border-clinic-line bg-white px-4 py-3"
                                            >
                                                <div className="flex items-start justify-between gap-3">
                                                    <div className="min-w-0">
                                                        <p className="text-[14px] font-semibold text-clinic-ink">
                                                            {service.name}
                                                        </p>
                                                        <p className="text-[12px] text-slate-500">
                                                            ₱
                                                            {Number(
                                                                service.price
                                                            ).toLocaleString(
                                                                undefined,
                                                                {
                                                                    minimumFractionDigits: 2,
                                                                }
                                                            )}
                                                            {service.note
                                                                ? ` · ${service.note}`
                                                                : ""}
                                                        </p>
                                                        {service.isAdded && (
                                                            <span className="mt-1 inline-block rounded-full bg-[#e6f6f2] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#1f7a63]">
                                                                Added service
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>

                                                {savedCharges.length > 0 && (
                                                    <div className="mt-2.5 space-y-1.5 border-t border-dashed border-slate-200 pt-2.5">
                                                        {savedCharges.map(
                                                            (item) => (
                                                                <div
                                                                    key={
                                                                        item.item_id
                                                                    }
                                                                    className="flex items-center justify-between gap-3 text-[12px]"
                                                                >
                                                                    <span className="min-w-0 text-slate-500">
                                                                        {
                                                                            item.description
                                                                        }
                                                                        <span className="ml-1.5 rounded-full bg-[#fdf1e1] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#a5620d]">
                                                                            Saved
                                                                        </span>
                                                                    </span>
                                                                    <span className="shrink-0 font-semibold text-clinic-ink">
                                                                        ₱
                                                                        {Number(
                                                                            item.subtotal
                                                                        ).toLocaleString(
                                                                            undefined,
                                                                            {
                                                                                minimumFractionDigits: 2,
                                                                            }
                                                                        )}
                                                                    </span>
                                                                </div>
                                                            )
                                                        )}
                                                    </div>
                                                )}

                                            </div>
                                        );
                                    })}

                                    {paymentServices.length === 0 && (
                                        <p className="rounded-xl border border-dashed border-slate-200 px-4 py-3 text-[13px] text-slate-400">
                                            No services are linked to this
                                            appointment.
                                        </p>
                                    )}
                                </div>
                                <p className="mt-1 text-[12px] text-slate-400">
                                    Need to add an extra charge? Use “Adjust bill”. Saved charges appear here.
                                </p>
                            </div>

                            {/* Discount Input */}
                            <div>
                                <label className="mb-2 block text-[13px] font-semibold text-clinic-ink">Discount (₱)</label>
                                <input
                                    type="number"
                                    value={discountInput}
                                    onChange={(e) =>
                                        changeDiscount(e.target.value)
                                    }
                                    className="w-full rounded-xl border border-clinic-line px-4 py-3 text-[15px] text-clinic-ink focus:border-clinic-blue focus:outline-none focus:ring-2 focus:ring-clinic-blue/15"
                                    min="0"
                                    max={newSubtotal}
                                />
                            </div>

                            {/* Totals */}
                            <div className="rounded-xl border border-slate-100 bg-[#f8fafc] p-4 text-[13px]">
                                <div className="flex justify-between text-slate-600">
                                    <span>
                                        Subtotal
                                    </span>
                                    <span className="font-semibold text-clinic-ink">
                                        ₱
                                        {newSubtotal.toLocaleString(
                                            undefined,
                                            { minimumFractionDigits: 2 }
                                        )}
                                    </span>
                                </div>
                                {currentDiscount > 0 && (
                                    <div className="mt-1.5 flex justify-between text-slate-600">
                                        <span>Discount</span>
                                        <span className="font-semibold text-[#c14848]">
                                            - ₱
                                            {currentDiscount.toLocaleString(
                                                undefined,
                                                { minimumFractionDigits: 2 }
                                            )}
                                        </span>
                                    </div>
                                )}
                                <div className="mt-2 flex justify-between border-t border-dashed border-slate-200 pt-2 font-semibold text-clinic-ink">
                                    <span>Total amount</span>
                                    <span>
                                        ₱
                                        {newTotalAmount.toLocaleString(
                                            undefined,
                                            { minimumFractionDigits: 2 }
                                        )}
                                    </span>
                                </div>
                                <div className="mt-1.5 flex justify-between text-slate-600">
                                    <span>Amount already paid</span>
                                    <span className="font-semibold text-clinic-ink">
                                        ₱
                                        {Number(
                                            selectedBill.amount_paid
                                        ).toLocaleString(undefined, {
                                            minimumFractionDigits: 2,
                                        })}
                                    </span>
                                </div>
                                <div className="mt-1.5 flex justify-between border-t border-dashed border-slate-200 pt-2">
                                    <span className="font-semibold text-slate-600">
                                        Current balance
                                    </span>
                                    <span className="font-bold text-[#a5620d]">
                                        ₱
                                        {newBalance.toLocaleString(
                                            undefined,
                                            { minimumFractionDigits: 2 }
                                        )}
                                    </span>
                                </div>
                            </div>

                            {/* Amount Input */}
                            <div>
                                <label className="mb-2 block text-[13px] font-semibold text-clinic-ink">Payment amount</label>
                                <input
                                    type="number"
                                    value={paymentAmount}
                                    onChange={(e) => setPaymentAmount(e.target.value)}
                                    className="w-full rounded-xl border border-clinic-line px-4 py-3 text-[15px] text-clinic-ink focus:border-clinic-blue focus:outline-none focus:ring-2 focus:ring-clinic-blue/15"
                                    min="0"
                                    max={newBalance}
                                    step="0.01"
                                    required
                                />
                            </div>

                            {/* Method Input */}
                            <div>
                                <label className="mb-2 block text-[13px] font-semibold text-clinic-ink">Payment method</label>
                                <select
                                    value={paymentMethod}
                                    onChange={(e) => setPaymentMethod(e.target.value)}
                                    className="w-full rounded-xl border border-clinic-line px-4 py-3 text-[15px] text-clinic-ink focus:border-clinic-blue focus:outline-none focus:ring-2 focus:ring-clinic-blue/15 appearance-none"
                                >
                                    <option value="cash">Cash</option>
                                    <option value="gcash">GCash</option>
                                    <option value="bank">Bank Transfer</option>
                                </select>
                            </div>

                            {/* Live Balance After Payment Calculation */}
                            <div className="rounded-xl bg-[#e6f6f2] p-4 flex justify-between items-center">
                                <span className="text-[13px] font-semibold text-[#1f7a63]">Balance after payment</span>
                                <span className="text-[16px] font-bold text-[#1f7a63]">
                                    ₱{finalBalanceAfterPayment.toLocaleString(undefined, {minimumFractionDigits: 2})}
                                </span>
                            </div>

                            {paymentError && (
                                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] font-medium text-red-700">
                                    {paymentError}
                                </div>
                            )}
                        </div>

                        <div className="flex items-center justify-end gap-3 border-t border-clinic-line bg-slate-50/60 px-8 py-5">
                            <button 
                                type="button" 
                                onClick={() => setShowPaymentModal(false)} 
                                className="rounded-xl border border-clinic-line bg-white px-6 py-2.5 text-[14px] font-semibold text-clinic-ink hover:bg-slate-50"
                            >
                                Cancel
                            </button>
                            <button 
                                type="submit" 
                                disabled={processing} 
                                className="rounded-xl bg-clinic-navy px-6 py-2.5 text-[14px] font-semibold text-white hover:bg-[#0f3a5c] disabled:opacity-50"
                            >
                                {processing ? "Saving..." : "Save payment"}
                            </button>
                        </div>
                    </form>
                )}
            </Modal>

            {/* ADJUST BILL MODAL */}
            <Modal
                show={showAdjustModal}
                onClose={() => !adjustProcessing && setShowAdjustModal(false)}
                maxWidth="2xl"
                closeable={false}
            >
                {selectedBill && (
                    <form onSubmit={submitAdjust} className="flex flex-col">
                        <div className="flex items-start justify-between border-b border-clinic-line px-8 py-6">
                            <div className="flex items-start gap-4">
                                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#eaf0fb] text-clinic-blue">
                                    <Pencil className="h-6 w-6" />
                                </span>
                                <div>
                                    <h2 className="text-[20px] font-semibold text-clinic-ink">
                                        Adjust bill
                                    </h2>
                                    <p className="mt-1 text-[14px] text-slate-500">
                                        Bill #{selectedBill.id.toString().padStart(4, "0")} · {selectedBill.patient_name}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowAdjustModal(false)}
                                disabled={adjustProcessing}
                                className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50"
                                aria-label="Close"
                            >
                                <X className="h-5 w-5" />
                            </button>
                        </div>

                        <div className="max-h-[55vh] overflow-y-auto px-8 py-6">
                            <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                Service lines
                            </p>

                            <div className="space-y-3">
                                {adjustGroups.map((group) => (
                                    <div
                                        key={group.key}
                                        className="rounded-xl border border-clinic-line"
                                    >
                                        <div className="flex items-center justify-between gap-3 border-b border-clinic-line px-4 py-3">
                                            <p className="text-[14px] font-semibold text-clinic-ink">
                                                {group.name}
                                            </p>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    addAdjustExtraCharge(group.key)
                                                }
                                                disabled={
                                                    adjustProcessing ||
                                                    ([...group.baseItems, ...group.extras].length >
                                                        0 &&
                                                        [...group.baseItems, ...group.extras].every(
                                                            (item) => item.pendingDelete
                                                        ))
                                                }
                                                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-clinic-line bg-white px-2.5 py-1.5 text-[12px] font-semibold text-clinic-ink transition hover:border-clinic-blue hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                                            >
                                                <Plus className="h-3.5 w-3.5" />
                                                Add charge
                                            </button>
                                        </div>

                                        {group.baseItems.length > 0 && (
                                            <div className="space-y-3 px-4 py-3.5">
                                                {group.baseItems.map((item) =>
                                                    renderAdjustLine(item)
                                                )}
                                            </div>
                                        )}

                                        {group.extras.length > 0 && (
                                            <div className="border-t border-dashed border-slate-200 bg-[#fffdf9] px-4 py-3">
                                                <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-[#a5620d]">
                                                    Extra charges
                                                </p>
                                                <div className="space-y-3">
                                                    {group.extras.map((item) =>
                                                        renderAdjustLine(
                                                            item,
                                                            true
                                                        )
                                                    )}
                                                </div>
                                            </div>
                                        )}
                                        {adjustExtraCharges
                                            .map((charge, index) => ({
                                                charge,
                                                index,
                                            }))
                                            .filter(
                                                ({ charge }) =>
                                                    String(charge.service_id) ===
                                                    String(group.key)
                                            ).length > 0 && (
                                            <div className="border-t border-dashed border-slate-200 bg-[#fffdf9] px-4 py-3">
                                                <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-[#a5620d]">
                                                    New extra charges
                                                </p>
                                                <div className="space-y-2">
                                                    {adjustExtraCharges
                                                        .map((charge, index) => ({
                                                            charge,
                                                            index,
                                                        }))
                                                        .filter(
                                                            ({ charge }) =>
                                                                String(
                                                                    charge.service_id
                                                                ) ===
                                                                String(group.key)
                                                        )
                                                        .map(({ charge, index }) => (
                                                            <div
                                                                key={index}
                                                                className="flex items-center gap-2"
                                                            >
                                                                <input
                                                                    type="text"
                                                                    value={charge.description}
                                                                    disabled={adjustProcessing}
                                                                    onChange={(e) =>
                                                                        updateAdjustExtraCharge(
                                                                            index,
                                                                            {
                                                                                description:
                                                                                    e.target.value,
                                                                            }
                                                                        )
                                                                    }
                                                                    placeholder="Charge description"
                                                                    maxLength={255}
                                                                    className="min-w-0 flex-1 rounded-lg border border-clinic-line bg-white px-2.5 py-1.5 text-[13px] text-clinic-ink placeholder:text-slate-400 focus:border-clinic-blue focus:outline-none focus:ring-2 focus:ring-clinic-blue/15 disabled:opacity-50"
                                                                />
                                                                <div className="relative w-28 shrink-0">
                                                                    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[12px] text-slate-400">
                                                                        ₱
                                                                    </span>
                                                                    <input
                                                                        type="number"
                                                                        min="0"
                                                                        step="0.01"
                                                                        value={charge.amount}
                                                                        disabled={adjustProcessing}
                                                                        onChange={(e) =>
                                                                            updateAdjustExtraCharge(
                                                                                index,
                                                                                {
                                                                                    amount:
                                                                                        e.target.value,
                                                                                }
                                                                            )
                                                                        }
                                                                        placeholder="0.00"
                                                                        className="w-full rounded-lg border border-clinic-line bg-white py-1.5 pl-6 pr-2 text-right text-[13px] text-clinic-ink placeholder:text-slate-400 focus:border-clinic-blue focus:outline-none focus:ring-2 focus:ring-clinic-blue/15 disabled:opacity-50"
                                                                    />
                                                                </div>
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        removeAdjustExtraCharge(
                                                                            index
                                                                        )
                                                                    }
                                                                    disabled={adjustProcessing}
                                                                    className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                                                                    aria-label="Remove extra charge"
                                                                >
                                                                    <Trash2 className="h-4 w-4" />
                                                                </button>
                                                            </div>
                                                        ))}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>

                            <div className="mt-5 rounded-xl border border-dashed border-clinic-line bg-slate-50/60 px-4 py-3.5">
                                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                    Add a service performed
                                </p>
                                <p className="mt-1 text-[12px] text-slate-500">
                                    Something was done at this visit that
                                    wasn&rsquo;t booked? Add it here — it&rsquo;s
                                    billed on this bill, no new appointment
                                    needed.
                                </p>
                                <div className="mt-3 flex flex-wrap items-center gap-2">
                                    <select
                                        value={newServiceId}
                                        onChange={(e) =>
                                            setNewServiceId(e.target.value)
                                        }
                                        disabled={adjustProcessing}
                                        className="min-w-0 flex-1 rounded-xl border border-clinic-line bg-white px-3 py-2.5 text-[14px] text-clinic-ink focus:border-clinic-blue focus:outline-none focus:ring-2 focus:ring-clinic-blue/15 disabled:opacity-50"
                                        aria-label="Service to add to this bill"
                                    >
                                        <option value="">
                                            Select a service…
                                        </option>
                                        {services.map((service) => (
                                            <option
                                                key={service.id}
                                                value={service.id}
                                            >
                                                {service.name} — ₱
                                                {Number(
                                                    service.price
                                                ).toLocaleString(undefined, {
                                                    minimumFractionDigits: 2,
                                                })}
                                            </option>
                                        ))}
                                    </select>
                                    <button
                                        type="button"
                                        onClick={addNewAdjustService}
                                        disabled={
                                            !newServiceId || adjustProcessing
                                        }
                                        className="inline-flex items-center gap-1.5 rounded-xl bg-clinic-navy px-4 py-2.5 text-[13px] font-semibold text-white transition hover:bg-[#0f3a5c] disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                        <Plus className="h-4 w-4" />
                                        Add service
                                    </button>
                                </div>
                            </div>

                            {adjustItems.some(
                                (item) =>
                                    !item.description &&
                                    item.pricing_type !== "variable"
                            ) && (
                                <p className="mt-3 flex items-start gap-2 text-[12px] text-slate-500">
                                    <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                    Fixed-price services are locked here. Update
                                    their price in the Dental services module.
                                </p>
                            )}

                            {adjustError && (
                                <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] font-medium text-red-700">
                                    {adjustError}
                                </div>
                            )}

                            <div className="mt-6 rounded-xl border border-clinic-line bg-slate-50/60 p-4">
                                <div className="flex justify-between text-[13px] text-slate-600">
                                    <span>Subtotal</span>
                                    <span className="font-semibold text-clinic-ink">
                                        ₱
                                        {adjustSubtotal.toLocaleString(
                                            undefined,
                                            {
                                                minimumFractionDigits: 2,
                                            }
                                        )}
                                    </span>
                                </div>

                                {adjustDiscount > 0 && (
                                    <div className="mt-1.5 flex justify-between text-[13px] text-slate-600">
                                        <span>Discount</span>
                                        <span className="font-semibold text-[#c14848]">
                                            - ₱
                                            {adjustDiscount.toLocaleString(
                                                undefined,
                                                {
                                                    minimumFractionDigits: 2,
                                                }
                                            )}
                                        </span>
                                    </div>
                                )}

                                <div className="mt-2 flex justify-between border-t border-dashed border-slate-200 pt-2 text-[14px] font-bold text-clinic-ink">
                                    <span>Total amount</span>
                                    <span>
                                        ₱
                                        {adjustTotal.toLocaleString(undefined, {
                                            minimumFractionDigits: 2,
                                        })}
                                    </span>
                                </div>

                                <div className="mt-1.5 flex justify-between text-[13px] text-slate-600">
                                    <span>Amount paid</span>
                                    <span className="font-semibold text-clinic-ink">
                                        ₱
                                        {adjustPaid.toLocaleString(undefined, {
                                            minimumFractionDigits: 2,
                                        })}
                                    </span>
                                </div>

                                <div className="mt-1.5 flex justify-between text-[13px]">
                                    <span className="font-semibold text-slate-600">
                                        Balance due
                                    </span>
                                    <span
                                        className={`font-bold ${
                                            adjustBalance > 0
                                                ? "text-[#c14848]"
                                                : "text-[#1f7a63]"
                                        }`}
                                    >
                                        ₱
                                        {adjustBalance.toLocaleString(
                                            undefined,
                                            {
                                                minimumFractionDigits: 2,
                                            }
                                        )}
                                    </span>
                                </div>
                            </div>
                        </div>

                        <div className="flex items-center justify-end gap-3 border-t border-clinic-line bg-slate-50/60 px-8 py-5">
                            <button
                                type="button"
                                onClick={() => setShowAdjustModal(false)}
                                disabled={adjustProcessing}
                                className="rounded-xl border border-clinic-line bg-white px-6 py-2.5 text-[14px] font-semibold text-clinic-ink transition hover:bg-slate-50 disabled:opacity-50"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={
                                    adjustProcessing ||
                                    adjustItems.length === 0
                                }
                                className="rounded-xl bg-clinic-navy px-6 py-2.5 text-[14px] font-semibold text-white shadow-sm transition hover:bg-[#0f3a5c] disabled:opacity-50"
                            >
                                {adjustProcessing
                                    ? "Saving..."
                                    : "Save changes"}
                            </button>
                        </div>
                    </form>
                )}
            </Modal>
        </ClinicLayout>
    );
}