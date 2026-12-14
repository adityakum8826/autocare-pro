import React from "react";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { ThemeProvider } from "./context/ThemeContext";
import { Layout } from "./components/Layout";
import { LockScreen } from "./components/LockScreen";
import Dashboard from "./pages/Dashboard";
import JobCards from "./pages/JobCards";
import Invoices from "./pages/Invoices";
import InvoiceCreate from "./pages/InvoiceCreate";
import Products from "./pages/Products";
import Customers from "./pages/Customers";
import Purchases from "./pages/Purchases";
import GstReports from "./pages/GstReports";
import BackupSync from "./pages/BackupSync";
import Updates from "./pages/Updates";
import Settings from "./pages/Settings";

const ProtectedRoutes: React.FC = () => {
  const { loading, isLocked } = useAuth();

  if (loading) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 bg-app text-main">
        <Loader2 className="h-8 w-8 animate-spin text-primary-600" />
        <p className="text-sm font-medium text-muted">Connecting to AutoCare Pro backend...</p>
      </div>
    );
  }

  if (isLocked) {
    return <LockScreen />;
  }

  return (
    <HashRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/job-cards" element={<JobCards />} />
          <Route path="/invoices" element={<Invoices />} />
          <Route path="/invoices/new" element={<InvoiceCreate />} />
          <Route path="/invoices/:id/edit" element={<InvoiceCreate />} />
          <Route path="/products" element={<Products />} />
          <Route path="/customers" element={<Customers />} />
          <Route path="/purchases" element={<Purchases />} />
          <Route path="/gst-reports" element={<GstReports />} />
          <Route path="/backup-sync" element={<BackupSync />} />
          <Route path="/updates" element={<Updates />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  );
};

export const App: React.FC = () => {
  return (
    <ThemeProvider>
      <AuthProvider>
        <ProtectedRoutes />
      </AuthProvider>
    </ThemeProvider>
  );
};

export default App;