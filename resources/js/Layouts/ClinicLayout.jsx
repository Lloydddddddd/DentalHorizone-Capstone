import { useState } from 'react';
import ClinicSidebar from '@/Components/Clinic/ClinicSidebar';
import ClinicTopbar from '@/Components/Clinic/ClinicTopbar';

const STORAGE_KEY = 'dh.sidebar.collapsed';

function readCollapsed() {
    try {
        return window.localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
        return false;
    }
}

export default function ClinicLayout({ children }) {
    const [collapsed, setCollapsed] = useState(readCollapsed);
    const [mobileOpen, setMobileOpen] = useState(false);

    const toggleCollapsed = () => {
        setCollapsed((prev) => {
            const next = !prev;
            try {
                window.localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
            } catch {
            
            }
            return next;
        });
    };

    return (
        <div
            className="flex h-screen overflow-hidden bg-clinic-canvas text-clinic-ink print:block print:h-auto print:overflow-visible print:bg-white"
            style={{ fontFamily: "'DM Sans', 'Geist Variable', system-ui, sans-serif" }}
        >
            <ClinicSidebar
                collapsed={collapsed}
                onToggleCollapsed={toggleCollapsed}
                mobileOpen={mobileOpen}
                onCloseMobile={() => setMobileOpen(false)}
            />

            <div className="flex min-w-0 flex-1 flex-col print:block">
                <ClinicTopbar onOpenMenu={() => setMobileOpen(true)} />
                <main className="flex-1 overflow-y-auto print:overflow-visible">{children}</main>
            </div>
        </div>
    );
}