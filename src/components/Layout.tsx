import React, { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  LayoutDashboard,
  Users,
  HeartHandshake,
  UserPlus,
  Baby,
  Droplets,
  QrCode,
  Landmark,
  BookText,
  Receipt,
  MessageSquare,
  Package,
  Shield,
  FileBarChart2,
  Settings,
  Menu,
  X,
  Search,
  LogOut,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Sun,
  Moon,
  Printer,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useTheme } from '../context/ThemeContext';
import { SYSTEM_LOGO_URL } from '../lib/constants';
import { hasPermission, ROLE_LABELS } from '../lib/permissions';
import { calculateAge, formatShortMemberId, todayIsoDate, triggerProfilePrint } from '../lib/utils';
import { Modal, primaryBtnClass, secondaryBtnClass } from './ui/Primitives';
import { BrandLogoLoader } from './GlobalSaveOverlay';
import type { ModuleKey } from '../types';

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

export interface NavItem {
  key: ModuleKey;
  label: string;
  section: 'Overview' | 'Congregation' | 'Operations' | 'Governance';
  icon: React.ComponentType<{ className?: string }>;
  iconAccent: string;
}

export const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', section: 'Overview', icon: LayoutDashboard, iconAccent: 'text-sky-600 dark:text-sky-400' },
  { key: 'members', label: 'Members', section: 'Congregation', icon: Users, iconAccent: 'text-blue-600 dark:text-blue-400' },
  { key: 'converts', label: 'New Converts', section: 'Congregation', icon: HeartHandshake, iconAccent: 'text-teal-600 dark:text-teal-400' },
  { key: 'visitors', label: 'Visitors', section: 'Congregation', icon: UserPlus, iconAccent: 'text-cyan-600 dark:text-cyan-400' },
  { key: 'children', label: 'Children Ministry', section: 'Congregation', icon: Baby, iconAccent: 'text-violet-600 dark:text-violet-400' },
  { key: 'baptisms', label: 'Water Baptism', section: 'Congregation', icon: Droplets, iconAccent: 'text-sky-600 dark:text-sky-300' },
  { key: 'attendance', label: 'Attendance', section: 'Operations', icon: QrCode, iconAccent: 'text-indigo-600 dark:text-indigo-400' },
  { key: 'finance', label: 'Finance & Ledger', section: 'Operations', icon: Landmark, iconAccent: 'text-emerald-600 dark:text-emerald-400' },
  { key: 'monthly_report', label: 'Monthly Report & Cashbook', section: 'Operations', icon: BookText, iconAccent: 'text-teal-600 dark:text-teal-400' },
  { key: 'tithes_statement', label: 'Tithes Statement', section: 'Operations', icon: Receipt, iconAccent: 'text-amber-600 dark:text-amber-400' },
  { key: 'sms', label: 'Bulk SMS & Comms', section: 'Operations', icon: MessageSquare, iconAccent: 'text-amber-600 dark:text-amber-400' },
  { key: 'assets', label: 'Assets & Equipment', section: 'Operations', icon: Package, iconAccent: 'text-orange-600 dark:text-orange-400' },
  { key: 'reports', label: 'Reports & Exports', section: 'Governance', icon: FileBarChart2, iconAccent: 'text-blue-600 dark:text-blue-300' },
  { key: 'users', label: 'Roles & Users', section: 'Governance', icon: Shield, iconAccent: 'text-rose-600 dark:text-rose-400' },
  { key: 'settings', label: 'Settings & Audit', section: 'Governance', icon: Settings, iconAccent: 'text-slate-600 dark:text-slate-300' },
];

function getInitials(name?: string): string {
  if (!name) return 'CZ';
  const parts = name.trim().split(/\s+/);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

export function Layout({
  activeModule,
  onSelectModule,
  globalSearch,
  onGlobalSearch,
  children,
}: {
  activeModule: ModuleKey;
  onSelectModule: (m: ModuleKey) => void;
  globalSearch: string;
  onGlobalSearch: (q: string) => void;
  children: React.ReactNode;
}) {
  const { profile, settings, signOut } = useAuth();
  const { members, loadingData } = useData();
  const { isDark, toggleTheme } = useTheme();
  const prefersReduced = useReducedMotion();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const [myDetailsOpen, setMyDetailsOpen] = useState(false);

  const linkedMember = profile
    ? members.find(
        (m) =>
          !m.archived &&
          ((profile.email && m.email && m.email.toLowerCase() === profile.email.toLowerCase()) ||
            m.fullName.toLowerCase() === profile.displayName.toLowerCase())
      ) || null
    : null;

  const visibleItems = NAV_ITEMS.filter((item) => hasPermission(profile, item.key, 'view'));
  const currentNav = visibleItems.find((i) => i.key === activeModule) ?? visibleItems[0];
  const sections: Array<NavItem['section']> = ['Overview', 'Congregation', 'Operations', 'Governance'];
  const initials = getInitials(profile?.displayName);

  const toggleSection = (section: string) => {
    setCollapsedSections((prev) => ({ ...prev, [section]: !prev[section] }));
  };

  const renderSidebarContent = (idPrefix: string) => (
    <div className="flex flex-col h-full bg-white/85 dark:bg-[#0b1325]/90 backdrop-blur-xl text-slate-700 dark:text-slate-200 select-none border-r border-slate-200/85 dark:border-slate-800/80 shadow-[1px_0_24px_-12px_rgba(15,23,42,0.12)] dark:shadow-[1px_0_28px_-10px_rgba(0,0,0,0.65)]">
      {/* Brand Header */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800/80 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#0b1f44] via-blue-800 to-indigo-700 p-1 flex items-center justify-center shrink-0 shadow-sm ring-1 ring-blue-400/35">
            <img
              src={SYSTEM_LOGO_URL}
              alt="The Church of Pentecost logo"
              className="w-full h-full object-contain"
            />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-950 dark:text-white truncate tracking-tight">
                COP Zion Suite
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {settings?.district || 'Zion Central District'}
              </div>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden lg:inline-flex p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation Sections */}
      <nav className="flex-1 overflow-y-auto py-4 px-2.5 space-y-4" aria-label="Main navigation">
        {sections.map((section) => {
          const items = visibleItems.filter((i) => i.section === section);
          if (items.length === 0) return null;
          const isSectionCollapsed = Boolean(collapsedSections[section]) && !collapsed;

          return (
            <div key={section}>
              {!collapsed && (
                <button
                  type="button"
                  onClick={() => toggleSection(section)}
                  className="w-full px-2.5 mb-1.5 flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 transition-colors cursor-pointer"
                >
                  <span>{section}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-150 ${
                      isSectionCollapsed ? '-rotate-90' : 'rotate-0'
                    }`}
                  />
                </button>
              )}
              <AnimatePresence initial={false}>
                {!isSectionCollapsed && (
                  <motion.div
                    initial={prefersReduced ? false : { opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={prefersReduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                    transition={{ duration: 0.16, ease: EASE_OUT }}
                    className="space-y-1 overflow-hidden"
                  >
                    {items.map((item) => {
                      const Icon = item.icon;
                      const active = activeModule === item.key;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => {
                            onSelectModule(item.key);
                            setMobileOpen(false);
                          }}
                          title={collapsed ? item.label : undefined}
                          className={`relative w-full flex items-center gap-3 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors duration-150 whitespace-nowrap cursor-pointer group ${
                            active
                              ? 'text-white'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100/80 dark:hover:bg-white/6'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId={`sidebar-active-${idPrefix}`}
                              transition={
                                prefersReduced
                                  ? { duration: 0 }
                                  : { type: 'spring', stiffness: 460, damping: 36 }
                              }
                              className="absolute inset-0 rounded-lg bg-gradient-to-r from-blue-600 via-blue-600 to-indigo-600 dark:from-blue-600/95 dark:to-indigo-500/95 shadow-sm ring-1 ring-blue-400/30"
                              aria-hidden="true"
                            />
                          )}
                          <Icon
                            className={`relative z-10 w-4 h-4 shrink-0 transition-transform duration-150 group-hover:scale-105 ${
                              active ? 'text-white' : item.iconAccent
                            }`}
                          />
                          {!collapsed && <span className="relative z-10 truncate">{item.label}</span>}
                        </button>
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </nav>

      {/* Sidebar Footer: Theme Switcher + User Profile + Sign Out */}
      <div className="p-3 border-t border-slate-200/80 dark:border-slate-800/80 shrink-0 space-y-2">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          title={collapsed ? (isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode') : undefined}
          className="w-full flex items-center justify-center lg:justify-between gap-2.5 px-2.5 py-2 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100/80 dark:bg-white/5 hover:bg-slate-200/75 dark:hover:bg-white/10 border border-slate-200/80 dark:border-white/10 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            {isDark ? (
              <Sun className="w-4 h-4 text-amber-400 shrink-0" />
            ) : (
              <Moon className="w-4 h-4 text-indigo-600 shrink-0" />
            )}
            {!collapsed && <span className="truncate">{isDark ? 'Light Theme' : 'Dark Theme'}</span>}
          </span>
          {!collapsed && (
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {isDark ? 'Dark' : 'Light'}
            </span>
          )}
        </button>

        {!collapsed && profile && (
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              setMyDetailsOpen(true);
            }}
            title="View & print my details"
            className="w-full text-left flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg bg-slate-50/90 dark:bg-white/5 hover:bg-blue-50/80 dark:hover:bg-white/10 border border-slate-200/80 dark:border-white/10 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-600 to-indigo-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                {initials}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {profile.displayName}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {ROLE_LABELS[profile.role]}
                </div>
              </div>
            </div>
            <Printer className="w-3.5 h-3.5 text-slate-400 dark:text-slate-400 shrink-0" />
          </button>
        )}

        <button
          type="button"
          onClick={signOut}
          title={collapsed ? 'Sign Out' : undefined}
          className="w-full flex items-center justify-center lg:justify-start gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-rose-700 dark:hover:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4 shrink-0 text-rose-500 dark:text-rose-400" />
          {!collapsed && <span>Sign Out</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#eef2f7] dark:bg-[#070d19] text-slate-950 dark:text-slate-100 relative overflow-x-clip">
      {/* Ambient Depth Glows (subtle, non-intrusive) */}
      <div
        aria-hidden="true"
        className="no-print pointer-events-none fixed inset-0 overflow-hidden z-0"
      >
        <div className="absolute -top-40 right-[-10%] w-[520px] h-[520px] rounded-full bg-blue-500/8 dark:bg-blue-600/12 blur-3xl" />
        <div className="absolute bottom-[-180px] left-[18%] w-[460px] h-[460px] rounded-full bg-indigo-500/6 dark:bg-indigo-600/10 blur-3xl" />
      </div>

      {/* Desktop Sidebar */}
      <aside
        className={`no-print hidden lg:block shrink-0 relative z-20 transition-[width] duration-200 ease-out ${
          collapsed ? 'w-[70px]' : 'w-64'
        }`}
      >
        <div className="sticky top-0 h-screen">{renderSidebarContent('desktop')}</div>
      </aside>

      {/* Mobile Slide-Over Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="no-print fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={prefersReduced ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs"
              onClick={() => setMobileOpen(false)}
              aria-hidden="true"
            />
            <motion.div
              initial={prefersReduced ? false : { x: -272 }}
              animate={{ x: 0 }}
              exit={prefersReduced ? { opacity: 0 } : { x: -272 }}
              transition={{ duration: 0.2, ease: EASE_OUT }}
              className="relative z-10 w-64 max-w-[82vw] h-full"
            >
              {renderSidebarContent('mobile')}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 relative z-10">
        <header className="no-print sticky top-0 z-30 h-16 surface-glass border-b px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10"
            >
              <Menu className="w-5 h-5" />
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 dark:text-slate-400 hidden sm:inline truncate">
                {settings?.churchName || 'COP Zion Assembly'}
              </span>
              <span className="text-slate-300 dark:text-slate-600 hidden sm:inline">/</span>
              <span className="font-semibold text-slate-950 dark:text-white truncate">
                {currentNav?.label || 'Dashboard'}
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="relative hidden md:block w-72">
              <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => onGlobalSearch(e.target.value)}
                placeholder="Quick search members..."
                aria-label="Quick search"
                className="w-full pl-9 pr-3 py-1.5 text-sm bg-slate-100/80 dark:bg-slate-900/70 border border-slate-200/90 dark:border-slate-700/80 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all"
              />
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              className="p-2 rounded-lg border border-slate-200/90 dark:border-slate-700/80 bg-white/80 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-600" />}
            </button>

            <button
              type="button"
              onClick={() => setMyDetailsOpen(true)}
              title="View & print my details"
              className="hidden sm:flex items-center gap-2.5 pl-3 pr-2 py-1 border-l border-slate-200 dark:border-slate-800 rounded-r-lg hover:bg-slate-100/80 dark:hover:bg-white/5 transition-colors cursor-pointer text-left"
            >
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#0e2a5c] to-blue-700 dark:from-blue-600 dark:to-indigo-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                {initials}
              </div>
              <div className="text-xs leading-tight">
                <div className="font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[140px]">
                  {profile?.displayName}
                </div>
                {profile && (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[140px]">
                    {ROLE_LABELS[profile.role]}
                  </div>
                )}
              </div>
              <Printer className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 ml-0.5 shrink-0" />
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          <AnimatePresence mode="wait">
            {loadingData ? (
              <motion.div
                key="workspace-loading"
                initial={prefersReduced ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
                transition={{ duration: 0.16, ease: EASE_OUT }}
                className="min-h-[60vh] flex items-center justify-center"
              >
                <div className="surface-card px-8 py-7 max-w-xs w-full">
                  <BrandLogoLoader
                    size="lg"
                    label="Loading Assembly Workspace..."
                    subtitle="Syncing congregation & treasury records"
                  />
                </div>
              </motion.div>
            ) : (
              <motion.div
                key={activeModule}
                initial={prefersReduced ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
                transition={{ duration: 0.16, ease: EASE_OUT }}
              >
                {children}
              </motion.div>
            )}
          </AnimatePresence>
        </main>
      </div>

      {/* Signed-in User Details & Print Modal */}
      <Modal
        open={myDetailsOpen && Boolean(profile)}
        onClose={() => setMyDetailsOpen(false)}
        title="My Account & Profile Details"
        subtitle={profile ? `${profile.displayName} · ${ROLE_LABELS[profile.role]}` : undefined}
        maxWidth="max-w-2xl"
      >
        {profile && (
          <div id="printable-profile-sheet" className="print-sheet space-y-5">
            {/* Official Print Header */}
            <div className="profile-print-header hidden print:flex items-center justify-between gap-4 pb-3 border-b-2 border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-[#0e2a5c] p-1.5 flex items-center justify-center shrink-0">
                  <img
                    src={SYSTEM_LOGO_URL}
                    alt="The Church of Pentecost logo"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div>
                  <div className="text-sm font-bold text-slate-950">
                    {settings?.churchName || 'The Church of Pentecost — Zion Assembly'}
                  </div>
                  <div className="text-[11px] text-slate-600">
                    User Account &amp; Personal Profile Details
                  </div>
                </div>
              </div>
              <div className="text-right text-[11px] text-slate-600">
                <div>Printed: {todayIsoDate()}</div>
                <div className="font-semibold text-slate-900">{ROLE_LABELS[profile.role]}</div>
              </div>
            </div>

            {/* Banner */}
            <div className="profile-print-hero rounded-xl bg-gradient-to-r from-[#091830] via-[#0e2650] to-[#133369] px-5 py-4 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                {linkedMember?.photoUrl ? (
                  <img
                    src={linkedMember.photoUrl}
                    alt={profile.displayName}
                    className="profile-print-avatar w-14 h-14 rounded-xl object-cover ring-2 ring-white/25 shrink-0"
                  />
                ) : (
                  <div className="profile-print-avatar w-14 h-14 rounded-xl bg-white/15 ring-2 ring-white/25 flex items-center justify-center text-lg font-bold shrink-0">
                    {initials}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-base font-bold text-white truncate">{profile.displayName}</div>
                  <div className="text-xs text-blue-200 truncate">{profile.email}</div>
                  <div className="text-xs text-sky-200 mt-0.5 font-medium">
                    {ROLE_LABELS[profile.role]} · {profile.active ? 'Active' : 'Inactive'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => triggerProfilePrint()}
                className="no-print inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-white text-[#0e2a5c] hover:bg-blue-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
              >
                <Printer className="w-3.5 h-3.5" />
                Print My Details
              </button>
            </div>

            {/* Account Credentials & Assignment */}
            <section className="surface-card overflow-hidden">
              <div className="profile-print-section-head px-4 py-3 border-b border-slate-200/80 dark:border-slate-800 flex items-center gap-2">
                <User className="w-4 h-4 text-blue-700 dark:text-sky-400 shrink-0" />
                <h4 className="text-sm font-bold text-slate-950 dark:text-slate-50">
                  Account &amp; Governance Role
                </h4>
              </div>
              <div className="profile-print-body px-4 py-1 divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                <div className="profile-print-row py-2.5 flex justify-between gap-3">
                  <span className="text-slate-500 dark:text-slate-400">Display Name</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {profile.displayName}
                  </span>
                </div>
                <div className="profile-print-row py-2.5 flex justify-between gap-3">
                  <span className="text-slate-500 dark:text-slate-400">Email Address</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {profile.email}
                  </span>
                </div>
                <div className="profile-print-row py-2.5 flex justify-between gap-3">
                  <span className="text-slate-500 dark:text-slate-400">Assigned Role</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {ROLE_LABELS[profile.role]}
                  </span>
                </div>
                {profile.username && (
                  <div className="profile-print-row py-2.5 flex justify-between gap-3">
                    <span className="text-slate-500 dark:text-slate-400">Username</span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {profile.username}
                    </span>
                  </div>
                )}
                {(profile.officerTitle || profile.position) && (
                  <div className="profile-print-row py-2.5 flex justify-between gap-3">
                    <span className="text-slate-500 dark:text-slate-400">Office / Position</span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100 text-right">
                      {profile.officerTitle || profile.position}
                    </span>
                  </div>
                )}
                {profile.phone && (
                  <div className="profile-print-row py-2.5 flex justify-between gap-3">
                    <span className="text-slate-500 dark:text-slate-400">Phone</span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {profile.phone}
                    </span>
                  </div>
                )}
                {(profile.gender || profile.dateOfBirth) && (
                  <div className="profile-print-row py-2.5 flex justify-between gap-3">
                    <span className="text-slate-500 dark:text-slate-400">Gender &amp; DOB</span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {[
                        profile.gender,
                        profile.dateOfBirth
                          ? `${profile.dateOfBirth}${
                              calculateAge(profile.dateOfBirth) !== null
                                ? ` (${calculateAge(profile.dateOfBirth)} yrs)`
                                : ''
                            }`
                          : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </div>
                )}
                {(profile.ministry || profile.shepherdingGroup) && (
                  <div className="profile-print-row py-2.5 flex justify-between gap-3">
                    <span className="text-slate-500 dark:text-slate-400">Ministry &amp; Group</span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100 text-right">
                      {[profile.ministry, profile.shepherdingGroup].filter(Boolean).join(' · ')}
                    </span>
                  </div>
                )}
                {profile.residentialAddress && (
                  <div className="profile-print-row py-2.5 flex justify-between gap-3">
                    <span className="text-slate-500 dark:text-slate-400">Residential Address</span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100 text-right">
                      {profile.residentialAddress}
                    </span>
                  </div>
                )}
                <div className="profile-print-row py-2.5 flex justify-between gap-3">
                  <span className="text-slate-500 dark:text-slate-400">Assembly / District</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100 text-right">
                    {settings?.churchName || 'The Church of Pentecost — Zion Assembly'}
                    {settings?.district ? ` (${settings.district})` : ''}
                  </span>
                </div>
                <div className="profile-print-row py-2.5 flex justify-between gap-3">
                  <span className="text-slate-500 dark:text-slate-400">Account Status</span>
                  <span
                    className={`font-semibold ${
                      profile.active
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {profile.active ? 'Active' : 'Inactive'}
                  </span>
                </div>
              </div>
            </section>

            {/* Linked Directory Profile (when matched) */}
            {linkedMember && (
              <section className="surface-card overflow-hidden">
                <div className="profile-print-section-head px-4 py-3 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
                  <h4 className="text-sm font-bold text-slate-950 dark:text-slate-50">
                    Linked Assembly Member Details
                  </h4>
                  <span className="font-mono text-xs font-bold tabular-nums text-blue-700 dark:text-sky-400">
                    ID {formatShortMemberId(linkedMember.membershipNumber)}
                  </span>
                </div>
                <div className="profile-print-body px-4 py-1 divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                  <div className="profile-print-row py-2.5 flex justify-between gap-3">
                    <span className="text-slate-500 dark:text-slate-400">Full Name</span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {linkedMember.fullName}
                    </span>
                  </div>
                  <div className="profile-print-row py-2.5 flex justify-between gap-3">
                    <span className="text-slate-500 dark:text-slate-400">Gender &amp; DOB</span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {linkedMember.gender}
                      {linkedMember.dateOfBirth
                        ? ` · ${linkedMember.dateOfBirth}${
                            calculateAge(linkedMember.dateOfBirth) !== null
                              ? ` (${calculateAge(linkedMember.dateOfBirth)} yrs)`
                              : ''
                          }`
                        : ''}
                    </span>
                  </div>
                  <div className="profile-print-row py-2.5 flex justify-between gap-3">
                    <span className="text-slate-500 dark:text-slate-400">Primary Phone</span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {linkedMember.primaryPhone}
                    </span>
                  </div>
                  <div className="profile-print-row py-2.5 flex justify-between gap-3">
                    <span className="text-slate-500 dark:text-slate-400">Officer Class &amp; Group</span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100 text-right">
                      {linkedMember.officerClass} · {linkedMember.shepherdingGroup || 'Unassigned'}
                    </span>
                  </div>
                  <div className="profile-print-row py-2.5 flex justify-between gap-3">
                    <span className="text-slate-500 dark:text-slate-400">Address / Suburb</span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100 text-right">
                      {[linkedMember.residentialAddress, linkedMember.suburb, linkedMember.gpsAddress]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </span>
                  </div>
                  <div className="profile-print-row py-2.5 flex justify-between gap-3">
                    <span className="text-slate-500 dark:text-slate-400">Baptism Standing</span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100 text-right">
                      Water: {linkedMember.waterBaptised ? 'Baptised' : 'Not Recorded'} · Spirit:{' '}
                      {linkedMember.holySpiritBaptised ? 'Baptised' : 'Not Recorded'}
                    </span>
                  </div>
                </div>
              </section>
            )}

            <div className="no-print flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setMyDetailsOpen(false)}
                className={secondaryBtnClass}
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => triggerProfilePrint()}
                className={primaryBtnClass}
              >
                <Printer className="w-4 h-4" />
                Print My Details
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
