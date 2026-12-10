import React, { useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DataProvider } from './context/DataContext';
import { AuthGate } from './components/AuthGate';
import { GlobalSaveOverlay } from './components/GlobalSaveOverlay';
import { Layout } from './components/Layout';
import { hasPermission } from './lib/permissions';
import { DashboardView } from './modules/DashboardView';
import { MembersView } from './modules/MembersView';
import { ConvertsView } from './modules/ConvertsView';
import { VisitorsView } from './modules/VisitorsView';
import { ChildrenView, BaptismView } from './modules/ChildrenBaptismView';
import { AttendanceView } from './modules/AttendanceView';
import { FinanceView } from './modules/FinanceView';
import { MonthlyReportView } from './modules/MonthlyReportView';
import { TithesStatementView } from './modules/TithesStatementView';
import { SmsView, AssetsView } from './modules/SmsAssetsView';
import { UsersRolesView, ReportsView, SettingsAuditView } from './modules/GovernanceView';
import type { ModuleKey } from './types';

function WorkspaceShell() {
  const { profile } = useAuth();
  const [activeModule, setActiveModule] = useState<ModuleKey>('dashboard');
  const [globalSearch, setGlobalSearch] = useState('');

  const safeModule: ModuleKey = hasPermission(profile, activeModule, 'view')
    ? activeModule
    : 'dashboard';

  const handleGlobalSearch = (q: string) => {
    setGlobalSearch(q);
    if (
      q.trim().length > 0 &&
      safeModule !== 'members' &&
      hasPermission(profile, 'members', 'view')
    ) {
      setActiveModule('members');
    }
  };

  const renderModule = () => {
    switch (safeModule) {
      case 'dashboard':
        return <DashboardView onNavigate={setActiveModule} />;
      case 'members':
        return <MembersView globalSearch={globalSearch} />;
      case 'converts':
        return <ConvertsView />;
      case 'visitors':
        return <VisitorsView />;
      case 'children':
        return <ChildrenView />;
      case 'baptisms':
        return <BaptismView />;
      case 'attendance':
        return <AttendanceView />;
      case 'finance':
        return <FinanceView />;
      case 'monthly_report':
        return <MonthlyReportView />;
      case 'tithes_statement':
        return <TithesStatementView />;
      case 'sms':
        return <SmsView />;
      case 'assets':
        return <AssetsView />;
      case 'users':
        return <UsersRolesView />;
      case 'reports':
        return <ReportsView />;
      case 'settings':
        return <SettingsAuditView />;
      default:
        return <DashboardView onNavigate={setActiveModule} />;
    }
  };

  return (
    <Layout
      activeModule={safeModule}
      onSelectModule={setActiveModule}
      globalSearch={globalSearch}
      onGlobalSearch={handleGlobalSearch}
    >
      {renderModule()}
    </Layout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <AuthGate>
            <DataProvider>
              <WorkspaceShell />
            </DataProvider>
          </AuthGate>
          <GlobalSaveOverlay />
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
