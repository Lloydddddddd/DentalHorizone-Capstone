import React, { useState } from "react";
import { Head, router, usePage } from "@inertiajs/react";
import { Search, ChevronRight, X, FileText, CreditCard, Pencil, Lock, AlertTriangle, Plus, Trash2 } from "lucide-react";
import ClinicLayout from "@/Layouts/ClinicLayout";
import Modal from "@/Components/Modal";

const FILTERS = [
    { key: "all", label: "All" },
    { key: "paid", label: "Paid" },
    { key: "partial", label: "Partial" },
    { key: "unpaid", label: "Unpaid" },
    { key: "cancelled", label: "Cancelled" },
];

export default function BillingIndex({ bills = [] }) {
    const { props } = usePage();
    const flash = props.flash || {};
    const isAdmin = !!props.auth?.user?.is_admin;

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
    const [extraCharges, setExtraCharges] = useState([]);
    const [paymentError, setPaymentError] = useState(null);
    const [processing, setProcessing] = useState(false);

    // Adjust-bill form state
    const [adjustItems, setAdjustItems] = useState([]);
    const [adjustError, setAdjustError] = useState(null);
    const [adjustProcessing, setAdjustProcessing] = useState(false);
    const [showOverrideConfirm, setShowOverrideConfirm] = useState(false);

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

    const openView = (bill) => {
        setSelectedBill(bill);
        setShowViewModal(true);
    };

    const openPayment = (bill) => {
        setSelectedBill(bill);
        const discount = Number(bill.discount) || 0;
        setDiscountInput(String(discount));
        setPaymentMethod("cash");
        setExtraCharges([]);
        setPaymentError(null);

        const subtotal = Number(bill.subtotal) || 0;
        const total = Math.max(0, subtotal - discount);
        const balance = Math.max(0, total - (Number(bill.amount_paid) || 0));
        setPaymentAmount(balance.toString());
        setShowPaymentModal(true);
    };

    // Balance that would remain if these extra charges and this discount were
    // applied to the currently selected bill.
    const balanceAfterCharges = (charges, discountValue, bill = selectedBill) => {
        if (!bill) return 0;
        const extrasTotal = charges.reduce(
            (sum, charge) => sum + (Number(charge.amount) || 0),
            0
        );
        const subtotal = (Number(bill.subtotal) || 0) + extrasTotal;
        const total = Math.max(0, subtotal - (Number(discountValue) || 0));
        return Math.max(0, total - (Number(bill.amount_paid) || 0));
    };

    const changeDiscount = (value) => {
        setDiscountInput(value);
        setPaymentAmount(String(balanceAfterCharges(extraCharges, value)));
    };

    const addExtraCharge = (serviceId) => {
        setExtraCharges((prev) => [
            ...prev,
            { service_id: serviceId, description: "", amount: "" },
        ]);
    };

    const updateExtraCharge = (index, patch) => {
        const next = extraCharges.map((charge, i) =>
            i === index ? { ...charge, ...patch } : charge
        );
        setExtraCharges(next);
        setPaymentAmount(String(balanceAfterCharges(next, discountInput)));
    };

    const removeExtraCharge = (index) => {
        const next = extraCharges.filter((_, i) => i !== index);
        setExtraCharges(next);
        setPaymentAmount(String(balanceAfterCharges(next, discountInput)));
    };

    const handleRecordPayment = (e) => {
        e.preventDefault();
        setPaymentError(null);

        const preparedCharges = extraCharges
            .filter(
                (charge) =>
                    (charge.description || "").trim() !== "" ||
                    (Number(charge.amount) || 0) > 0
            )
            .map((charge) => ({
                service_id: charge.service_id,
                description: (charge.description || "").trim(),
                amount: Number(charge.amount) || 0,
            }));

        if (
            preparedCharges.some(
                (charge) => !charge.description || charge.amount <= 0
            )
        ) {
            setPaymentError(
                "Each extra charge needs a description and an amount greater than zero."
            );
            return;
        }

        setProcessing(true);

        router.post(
            route("billing.pay", selectedBill.id),
            {
                amount: Number(paymentAmount) || 0,
                discount: Number(discountInput) || 0,
                payment_method: paymentMethod,
                extra_charges: preparedCharges,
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
    const extraChargesTotal = extraCharges.reduce(
        (sum, charge) => sum + (Number(charge.amount) || 0),
        0
    );
    const currentDiscount = Math.max(0, parseFloat(discountInput) || 0);
    const newSubtotal = baseSubtotal + extraChargesTotal;
    const newTotalAmount = Math.max(0, newSubtotal - currentDiscount);
    const newBalance = Math.max(
        0,
        newTotalAmount - (selectedBill?.amount_paid || 0)
    );
    const finalBalanceAfterPayment = Math.max(
        0,
        newBalance - (parseFloat(paymentAmount) || 0)
    );

    /* ── Adjust bill (line item pricing) ─────────────────────────── */
    const openAdjust = (bill) => {
        setSelectedBill(bill);
        setAdjustItems(
            (bill.items || []).map((item) => ({
                id: item.item_id,
                name: item.name,
                description: item.description || null,
                qty: Number(item.qty) || 1,
                pricing_type: item.pricing_type || "fixed",
                original_price: Number(item.unit_price) || 0,
                unit_price: Number(item.unit_price) || 0,
            }))
        );
        setAdjustError(null);
        setShowOverrideConfirm(false);
        setShowAdjustModal(true);
    };

    const setAdjustPrice = (index, value) => {
        setAdjustItems((prev) =>
            prev.map((item, i) =>
                i === index ? { ...item, unit_price: value } : item
            )
        );
    };

    const fixedChanges = adjustItems.filter(
        (item) =>
            item.pricing_type !== "variable" &&
            Number(item.unit_price) !== Number(item.original_price)
    );

    const adjustSubtotal = adjustItems.reduce(
        (sum, item) => sum + (Number(item.unit_price) || 0) * item.qty,
        0
    );
    const adjustDiscount = Number(selectedBill?.discount) || 0;
    const adjustTotal = Math.max(0, adjustSubtotal - adjustDiscount);
    const adjustPaid = Number(selectedBill?.amount_paid) || 0;
    const adjustBalance = Math.max(0, adjustTotal - adjustPaid);

    const saveAdjust = () => {
        if (!selectedBill) return;

        setAdjustProcessing(true);
        setAdjustError(null);

        router.put(
            route("billing.items", selectedBill.id),
            {
                items: adjustItems.map((item) => ({
                    id: item.id,
                    unit_price: Number(item.unit_price) || 0,
                })),
            },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setShowAdjustModal(false);
                    setShowOverrideConfirm(false);
                    setAdjustProcessing(false);
                },
                onError: (errs) => {
                    setAdjustError(
                        errs.items ||
                            errs.message ||
                            "Unable to update the bill. Please try again."
                    );
                    setShowOverrideConfirm(false);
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

        // Changing a fixed price is an administrator action and needs an
        // explicit confirmation before it is submitted.
        if (fixedChanges.length > 0) {
            setShowOverrideConfirm(true);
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
                                                <span className="mt-1.5 inline-flex rounded-full bg-[#fbe5e5] px-2.5 py-0.5 text-[11px] font-semibold text-[#c14848]">
                                                    Cancelled appointment
                                                </span>
                                            )}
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
                                            <div className="flex items-center justify-center gap-2">
                                                <button
                                                    onClick={() => openView(bill)}
                                                    className="inline-flex items-center gap-1.5 rounded-xl border border-clinic-line bg-white px-4 py-2 text-[13px] font-semibold text-clinic-ink transition hover:border-clinic-blue hover:bg-slate-50"
                                                >
                                                    View <ChevronRight className="h-4 w-4" />
                                                </button>
                                                {!bill.is_cancelled && bill.items?.length > 0 && (
                                                    <button
                                                        onClick={() => openAdjust(bill)}
                                                        className="inline-flex items-center gap-1.5 rounded-xl border border-clinic-line bg-white px-4 py-2 text-[13px] font-semibold text-clinic-ink transition hover:border-clinic-blue hover:bg-slate-50"
                                                    >
                                                        <Pencil className="h-3.5 w-3.5" />
                                                        Adjust bill
                                                    </button>
                                                )}
                                                {!bill.is_cancelled && bill.balance > 0 && (
                                                    <button
                                                        onClick={() => openPayment(bill)}
                                                        className="inline-flex items-center rounded-xl border border-orange-200 bg-[#fdf1e1] px-4 py-2 text-[13px] font-semibold text-[#a5620d] transition hover:bg-[#fcefd7]"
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
                            </div>
                            <div className="flex items-center gap-2">
                                {selectedBill.is_cancelled && (
                                    <span className="inline-flex rounded-full bg-[#fbe5e5] px-3 py-1 text-[12px] font-semibold text-[#c14848]">
                                        Cancelled appointment
                                    </span>
                                )}
                                {getStatusPill(getBillStatus(selectedBill))}
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-8 px-8 py-7">
                            <div>
                                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">Patient ID</p>
                                <p className="text-[14px] font-semibold text-clinic-ink">#{selectedBill.id}</p>
                            </div>
                            <div>
                                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">Appointment ID</p>
                                <p className="text-[14px] font-semibold text-clinic-ink">#{selectedBill.id}</p>
                            </div>
                            <div>
                                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">Billing Date</p>
                                <p className="text-[14px] font-semibold text-clinic-ink">{formatDate(selectedBill.billing_date)}</p>
                            </div>
                            <div>
                                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">Last Updated</p>
                                <p className="text-[14px] font-semibold text-clinic-ink">{formatDate(selectedBill.billing_date)}</p>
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
                                                            Teeth extracted:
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
                                        {(selectedBill.appointment_services || []).length} service(s)
                                    </span>
                                </div>

                                <div className="space-y-3">
                                    {(selectedBill.appointment_services || []).map((service) => {
                                        const pendingCharges = extraCharges
                                            .map((charge, index) => ({ charge, index }))
                                            .filter(
                                                ({ charge }) =>
                                                    Number(charge.service_id) ===
                                                    Number(service.id)
                                            );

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
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            addExtraCharge(
                                                                service.id
                                                            )
                                                        }
                                                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-clinic-line bg-white px-2.5 py-1.5 text-[12px] font-semibold text-clinic-ink transition hover:border-clinic-blue hover:bg-slate-50"
                                                    >
                                                        <Plus className="h-3.5 w-3.5" />
                                                        Add charge
                                                    </button>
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

                                                {pendingCharges.length > 0 && (
                                                    <div className="mt-2.5 space-y-2 border-t border-dashed border-slate-200 pt-2.5">
                                                        {pendingCharges.map(
                                                            ({
                                                                charge,
                                                                index,
                                                            }) => (
                                                                <div
                                                                    key={index}
                                                                    className="flex items-center gap-2"
                                                                >
                                                                    <input
                                                                        type="text"
                                                                        value={
                                                                            charge.description
                                                                        }
                                                                        onChange={(
                                                                            e
                                                                        ) =>
                                                                            updateExtraCharge(
                                                                                index,
                                                                                {
                                                                                    description:
                                                                                        e
                                                                                            .target
                                                                                            .value,
                                                                                }
                                                                            )
                                                                        }
                                                                        placeholder="Charge description"
                                                                        maxLength={
                                                                            255
                                                                        }
                                                                        className="min-w-0 flex-1 rounded-lg border border-clinic-line px-2.5 py-1.5 text-[13px] text-clinic-ink placeholder:text-slate-400 focus:border-clinic-blue focus:outline-none focus:ring-2 focus:ring-clinic-blue/15"
                                                                    />
                                                                    <div className="relative w-28 shrink-0">
                                                                        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[12px] text-slate-400">
                                                                            ₱
                                                                        </span>
                                                                        <input
                                                                            type="number"
                                                                            min="0"
                                                                            step="0.01"
                                                                            value={
                                                                                charge.amount
                                                                            }
                                                                            onChange={(
                                                                                e
                                                                            ) =>
                                                                                updateExtraCharge(
                                                                                    index,
                                                                                    {
                                                                                        amount:
                                                                                            e
                                                                                                .target
                                                                                                .value,
                                                                                    }
                                                                                )
                                                                            }
                                                                            placeholder="0.00"
                                                                            className="w-full rounded-lg border border-clinic-line py-1.5 pl-6 pr-2 text-right text-[13px] text-clinic-ink placeholder:text-slate-400 focus:border-clinic-blue focus:outline-none focus:ring-2 focus:ring-clinic-blue/15"
                                                                        />
                                                                    </div>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            removeExtraCharge(
                                                                                index
                                                                            )
                                                                        }
                                                                        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                                                                        aria-label="Remove extra charge"
                                                                    >
                                                                        <Trash2 className="h-4 w-4" />
                                                                    </button>
                                                                </div>
                                                            )
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}

                                    {(selectedBill.appointment_services || [])
                                        .length === 0 && (
                                        <p className="rounded-xl border border-dashed border-slate-200 px-4 py-3 text-[13px] text-slate-400">
                                            No services are linked to this
                                            appointment.
                                        </p>
                                    )}
                                </div>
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
                                        {extraChargesTotal > 0
                                            ? " (incl. extra charges)"
                                            : ""}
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
                                {adjustItems.map((item, idx) => {
                                    const isFixed = item.pricing_type !== "variable";
                                    const locked = isFixed && !isAdmin;
                                    const changed =
                                        isFixed &&
                                        Number(item.unit_price) !==
                                            Number(item.original_price);

                                    return (
                                        <div
                                            key={item.id}
                                            className="rounded-xl border border-clinic-line px-4 py-3.5"
                                        >
                                            <div className="flex flex-wrap items-center justify-between gap-4">
                                                <div className="min-w-0 flex-1">
                                                    <p className="text-[14px] font-semibold text-clinic-ink">
                                                        {item.name}
                                                    </p>
                                                    {item.description && (
                                                        <p className="mt-0.5 text-[12px] text-slate-500">
                                                            {item.description}
                                                        </p>
                                                    )}
                                                    <div className="mt-1 flex flex-wrap items-center gap-2">
                                                        <span
                                                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                                                                isFixed
                                                                    ? "bg-[#eaf0fb] text-clinic-blue"
                                                                    : "bg-[#e6f6f2] text-[#1f7a63]"
                                                            }`}
                                                        >
                                                            {isFixed ? "Fixed" : "Variable"}
                                                        </span>
                                                        {item.description && (
                                                            <span className="rounded-full bg-[#fdf1e1] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#a5620d]">
                                                                Extra charge
                                                            </span>
                                                        )}
                                                        <span className="text-[12px] text-slate-400">
                                                            Qty {item.qty}
                                                        </span>
                                                        {locked && (
                                                            <span className="inline-flex items-center gap-1 text-[12px] font-medium text-slate-400">
                                                                <Lock className="h-3 w-3" />
                                                                Admin only
                                                            </span>
                                                        )}
                                                        {changed && (
                                                            <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-amber-600">
                                                                <AlertTriangle className="h-3 w-3" />
                                                                Admin override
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
                                                            disabled={
                                                                locked ||
                                                                adjustProcessing
                                                            }
                                                            onChange={(e) =>
                                                                setAdjustPrice(
                                                                    idx,
                                                                    e.target.value
                                                                )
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
                                                            (Number(
                                                                item.unit_price
                                                            ) || 0) * item.qty
                                                        ).toLocaleString(
                                                            undefined,
                                                            {
                                                                minimumFractionDigits: 2,
                                                            }
                                                        )}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            {!isAdmin &&
                                adjustItems.some(
                                    (item) => item.pricing_type !== "variable"
                                ) && (
                                    <p className="mt-3 flex items-start gap-2 text-[12px] text-slate-500">
                                        <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                        Fixed-price services are locked. An
                                        administrator can authorize a change.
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

                        {showOverrideConfirm ? (
                            <div className="border-t border-amber-200 bg-amber-50 px-8 py-5">
                                <div className="flex items-start gap-3">
                                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                                    <div>
                                        <p className="text-[14px] font-semibold text-amber-800">
                                            Confirm fixed-price override
                                        </p>
                                        <p className="mt-1 text-[13px] leading-relaxed text-amber-700">
                                            You are changing the fixed price of{" "}
                                            <span className="font-semibold">
                                                {fixedChanges
                                                    .map((item) =>
                                                        item.description
                                                            ? `${item.name} — ${item.description}`
                                                            : item.name
                                                    )
                                                    .join(", ")}
                                            </span>
                                            . This is an administrator
                                            override and will apply to this bill
                                            only. Continue?
                                        </p>
                                    </div>
                                </div>

                                <div className="mt-4 flex justify-end gap-3">
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setShowOverrideConfirm(false)
                                        }
                                        disabled={adjustProcessing}
                                        className="rounded-xl border border-amber-300 bg-white px-5 py-2.5 text-[14px] font-semibold text-amber-800 transition hover:bg-amber-100 disabled:opacity-60"
                                    >
                                        Go back
                                    </button>
                                    <button
                                        type="button"
                                        onClick={saveAdjust}
                                        disabled={adjustProcessing}
                                        className="rounded-xl bg-amber-600 px-5 py-2.5 text-[14px] font-semibold text-white shadow-sm transition hover:bg-amber-700 disabled:opacity-60"
                                    >
                                        {adjustProcessing
                                            ? "Saving..."
                                            : "Confirm & save"}
                                    </button>
                                </div>
                            </div>
                        ) : (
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
                        )}
                    </form>
                )}
            </Modal>
        </ClinicLayout>
    );
}