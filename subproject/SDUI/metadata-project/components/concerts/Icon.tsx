const PATHS = {
    home: <><path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/></>,
    ticket: <><path d="M3 8a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v2a2 2 0 0 0 0 4v2a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-2a2 2 0 0 0 0-4zM9 7v10" /></>,
    route: <><circle cx="6" cy="18" r="2.4"/><circle cx="18" cy="6" r="2.4"/><path d="M8.4 18H15a3.5 3.5 0 0 0 0-7H9a3 3 0 0 1 0-5h6.6"/></>,
    pin: <><path d="M12 21c4.5-4.6 7-8 7-11a7 7 0 0 0-14 0c0 3 2.5 6.4 7 11z"/><circle cx="12" cy="10" r="2.5"/></>,
    user: <><circle cx="12" cy="8" r="4"/><path d="M4.5 20c1-4 4-5.5 7.5-5.500s6.5 1.5 7.5 5.5"/></>,
    heart: <><path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/></>,
    bell: <><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.500h4"/></>,
    globe: <><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.500c5 5.5 5 11.5 0 17M12 3.500c-5 5.5-5 11.5 0 17"/></>,
    search: <><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></>,
    check: <><path d="M5 12.500l4.5 4.500L19 7.5"/></>,
    back: <><path d="M14.5 5l-7 7 7 7"/></>,
    share: <><path d="M12 15V4M8 7.500L12 3.500l4 4M5 12v7h14v-7"/></>,
    walk: <><circle cx="13" cy="4.5" r="1.8"/><path d="M9 21l2.5-6-2-3 1-4.5 3.5 1 1.5 3 2.5 1M11.5 15l3 2 1 4M10.5 7.500L7.5 9.5 7 12.5"/></>,
    train: <><rect x="5.5" y="3.5" width="13" height="13" rx="3"/><path d="M5.5 11h13M9 20.500l1.5-4M15 20.500l-1.5-4M9 13.800h.01M15 13.800h.01"/></>,
    locker: <><rect x="4.5" y="4" width="15" height="16" rx="2"/><path d="M12 4v16M4.5 12h15M9.5 8h.01M17 8h.01M9.5 16h.01M17 16h.01"/></>,
    moon: <><path d="M19.5 14.500A8 8 0 0 1 9.5 4.500a8 8 0 1 0 10 10z"/></>,
    bowl: <><path d="M3.5 11h17a8.5 8.5 0 0 1-5 7.700V20h-7v-1.300a8.5 8.5 0 0 1-5-7.700zM9 7.500c0-1.5 1.5-1.5 1.5-3M13.5 7.500c0-1.5 1.5-1.5 1.5-3"/></>,
    bag: <><path d="M5 8.500h14l1 11.500H4zM8.5 11V7a3.5 3.5 0 0 1 7 0v4"/></>,
    bed: <><path d="M3.5 18V7M3.5 14h17v4M20.5 14v-1.500a3 3 0 0 0-3-3H10V14"/><circle cx="6.8" cy="11" r="1.6"/></>,
} as const;
export type IconName = keyof typeof PATHS;

export default function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
    return (
        <svg aria-hidden="true" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
            {PATHS[name]}
        </svg>
    );
}
