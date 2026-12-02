import React from "react";

const TONES = {
    view: "text-clinic-ink hover:border-clinic-blue hover:bg-slate-50",
    reschedule: "text-[#a5620d] hover:border-[#e7c79a] hover:bg-[#fdf1df]",
    cancel: "text-[#c14848] hover:border-red-200 hover:bg-red-50",
    edit: "text-[#157a64] hover:border-[#bfe4da] hover:bg-[#e6f6f2]",
    neutral: "text-clinic-ink hover:border-clinic-blue hover:bg-slate-50",
};

/**
 * Small pill button used for the appointment table actions so View,
 * Reschedule, Cancel and Edit all share the same shape and behaviour.
 * Mirrors the Billing table's outlined "View" pill.
 */
export default function RowAction({
    tone = "view",
    className = "",
    children,
    ...props
}) {
    return (
        <button
            type="button"
            className={`inline-flex items-center gap-1.5 rounded-xl border border-clinic-line bg-white px-4 py-2 text-[13px] font-semibold transition disabled:opacity-50 ${TONES[tone] ?? TONES.neutral} ${className}`}
            {...props}
        >
            {children}
        </button>
    );
}
