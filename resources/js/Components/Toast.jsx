import React, { useEffect } from "react";
import { AlertCircle, CheckCircle2, X } from "lucide-react";

/**
 * Lightweight corner notification used for action feedback (e.g. cancelling
 * an appointment). Auto-dismisses after a few seconds.
 */
export default function Toast({ type = "success", message, onClose }) {
    useEffect(() => {
        if (!message) return undefined;

        const timer = setTimeout(() => onClose?.(), 4500);
        return () => clearTimeout(timer);
    }, [message, onClose]);

    if (!message) return null;

    const isError = type === "error";
    const Icon = isError ? AlertCircle : CheckCircle2;

    return (
        <div className="fixed bottom-6 right-6 z-[100] w-full max-w-sm px-4 sm:px-0">
            <div
                role="status"
                className={`flex items-start gap-3 rounded-xl border px-4 py-3 shadow-lg ${
                    isError
                        ? "border-red-200 bg-red-50"
                        : "border-emerald-200 bg-emerald-50"
                }`}
            >
                <Icon
                    className={`mt-0.5 h-5 w-5 shrink-0 ${
                        isError ? "text-red-500" : "text-emerald-600"
                    }`}
                />
                <p
                    className={`flex-1 text-[14px] font-medium ${
                        isError ? "text-red-800" : "text-emerald-800"
                    }`}
                >
                    {message}
                </p>
                <button
                    type="button"
                    onClick={onClose}
                    className={`rounded-md p-1 transition ${
                        isError
                            ? "text-red-400 hover:bg-red-100 hover:text-red-600"
                            : "text-emerald-500 hover:bg-emerald-100 hover:text-emerald-700"
                    }`}
                    aria-label="Dismiss notification"
                >
                    <X className="h-4 w-4" />
                </button>
            </div>
        </div>
    );
}
