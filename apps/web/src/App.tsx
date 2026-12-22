import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import AdminApp from "./AdminApp";
import KrecemApp from "./KrecemApp";
import { ToastProvider } from "./toast";

export default function App() {
  return (
    <ToastProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<KrecemApp route="home" />} />
          <Route path="/about" element={<KrecemApp route="about" />} />
          <Route path="/cookies" element={<KrecemApp route="cookies" />} />
          <Route path="/login" element={<KrecemApp route="login" />} />
          <Route path="/admin" element={<AdminApp />} />
          <Route path="/dashboard" element={<KrecemApp route="dashboard" />} />
          <Route path="/dashboard/requests" element={<KrecemApp route="requests" />} />
          <Route path="/dashboard/calendar" element={<KrecemApp route="calendar" />} />
          <Route path="/dashboard/services" element={<KrecemApp route="services" />} />
          <Route path="/dashboard/wallet" element={<KrecemApp route="wallet" />} />
          <Route path="/dashboard/profile" element={<KrecemApp route="profile" />} />
          <Route path="/dashboard/plans" element={<KrecemApp route="plans" />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ToastProvider>
  );
}
