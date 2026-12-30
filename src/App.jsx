import { useEffect, useMemo, useState } from "react";
import { AppLayout } from "./components/layout/AppLayout";
import { Dashboard } from "./pages/Dashboard";
import { Customers } from "./pages/Customers";
import { Expenses } from "./pages/Expenses";
import { FirebaseSetup } from "./pages/FirebaseSetup";
import { Login } from "./pages/Login";
import { Orders } from "./pages/Orders";
import { Pricing } from "./pages/Pricing";
import { Settings } from "./pages/Settings";
import { Settlements } from "./pages/Settlements";
import { useAuth } from "./hooks/useAuth";
import { useWashoraData } from "./hooks/useWashoraData";
import { useAppDirectory } from "./hooks/useAppDirectory";
import { isFirebaseConfigured } from "./services/firebase";
import { releaseAppOrderNumber } from "./services/dataService";
import { requestAppBooking } from "./services/appBookings";
import { initFirebaseAnalytics } from "./services/firebase";
import { disableOrderPush } from "./services/orderPush";

const pickupViewKey = "washora-admin-pickup-view";

function initialPage() {
  try {
    return new URLSearchParams(location.search).has("orders") || localStorage.getItem(pickupViewKey) === "open"
      ? "Orders" : "Dashboard";
  } catch {
    return "Dashboard";
  }
}

function LoadingScreen() {
  return (
    <main className="loading-screen">
      <img src="/washora-logo.jpeg" alt="Washora Laundry Services" />
      <span>Loading Washora</span>
    </main>
  );
}

export default function App() {
  const [activePage, setActivePage] = useState(initialPage);
  const auth = useAuth();
  const data = useWashoraData({ enabled: Boolean(auth.user) });
  const { orders: appOrders, customers: appCustomers, error: appError, refresh } = useAppDirectory(auth.user);
  const orders = useMemo(() => [...data.orders, ...appOrders], [data.orders, appOrders]);
  const customers = useMemo(() => [...data.customers, ...appCustomers], [data.customers, appCustomers]);

  useEffect(() => {
    initFirebaseAnalytics().catch(() => {});
  }, []);

  useEffect(() => {
    try {
      if (activePage === "Orders") localStorage.setItem(pickupViewKey, "open");
      else localStorage.removeItem(pickupViewKey);
    } catch {
      // Storage may be disabled by the browser.
    }
  }, [activePage]);

  useEffect(() => {
    if (activePage === "Orders" || activePage === "Customers") refresh();
  }, [activePage, refresh]);

  useEffect(() => {
    const worker = navigator.serviceWorker;
    function onNotification({ data: message }) {
      if (message === "washora-new-order") refresh();
      if (message === "washora-open-orders") {
        setActivePage("Orders");
        refresh();
      }
    }
    worker?.addEventListener("message", onNotification);
    return () => worker?.removeEventListener("message", onNotification);
  }, [refresh]);

  if (auth.loading || data.loading) {
    return <LoadingScreen />;
  }

  if (auth.requiresFirebaseSetup || data.requiresFirebaseSetup) {
    return <FirebaseSetup />;
  }

  if (!auth.user) {
    return <Login error={auth.error} onLogin={auth.login} />;
  }

  const pageProps = {
    orders,
    customers,
    expenses: data.expenses,
    settlements: data.settlements,
    priceItems: data.priceItems,
    settings: data.settings,
  };

  async function changeAppRecord(path, method, query, body) {
    await requestAppBooking(auth.user, path, { method, query, body });
    if (path === "orders" && method === "DELETE" && isFirebaseConfigured) {
      try {
        await releaseAppOrderNumber(query.reference);
      } finally {
        refresh();
      }
      return;
    }
    refresh();
  }

  function saveOrder(order, originalReceiptId) {
    return order.appReference
      ? changeAppRecord("orders", "PATCH", { reference: order.appReference }, order)
      : data.upsertOrder(order, originalReceiptId);
  }

  function changeOrderStatus(id, patch) {
    const order = appOrders.find((entry) => entry.id === id);
    return order
      ? changeAppRecord("orders", "PATCH", { reference: order.appReference }, patch)
      : data.updateOrderStatus(id, patch);
  }

  function deleteOrder(id) {
    const order = appOrders.find((entry) => entry.id === id);
    return order
      ? changeAppRecord("orders", "DELETE", { reference: order.appReference })
      : data.deleteOrder(id);
  }

  function saveCustomer(customer) {
    return customer.appCustomerId
      ? changeAppRecord("customers", "PATCH", { id: customer.appCustomerId }, customer)
      : data.upsertCustomer(customer);
  }

  const page = {
    Dashboard: <Dashboard {...pageProps} onOpenOrders={() => setActivePage("Orders")} />,
    Orders: (
      <Orders
        {...pageProps}
        ticketUser={auth.user}
        onDeleteOrder={deleteOrder}
        onSaveOrder={saveOrder}
        onStatusChange={changeOrderStatus}
      />
    ),
    Customers: <Customers {...pageProps} onSaveCustomer={saveCustomer} />,
    Expenses: (
      <Expenses
        expenses={data.expenses}
        onSaveExpense={data.upsertExpense}
        onDeleteExpense={data.deleteExpense}
      />
    ),
    Settlements: (
      <Settlements
        expenses={data.expenses}
        settlements={data.settlements}
        onCreateSettlement={data.createSettlement}
      />
    ),
    Pricing: <Pricing priceItems={data.priceItems} onSavePriceItem={data.upsertPriceItem} />,
    Settings: (
      <Settings
        demoStorageSummary={data.demoStorageSummary}
        isDemoMode={data.isDemoMode}
        settings={data.settings}
        onImportExcelFile={data.importExcelFile}
        onMigrateDemoStorage={data.migrateDemoStorage}
        onResetDemo={data.resetDemoData}
        onSeedRemote={data.seedRemote}
        onUpdateSettings={data.updateSettings}
      />
    ),
  }[activePage];

  return (
    <AppLayout
      activePage={activePage}
      isDemoMode={data.isDemoMode}
      onLogout={async () => {
        await disableOrderPush(auth.user).catch(() => {});
        await auth.logout();
      }}
      onPageChange={setActivePage}
      onResetDemo={data.resetDemoData}
    >
      {data.error ? <div className="error-banner">{data.error}</div> : null}
      {appError && (activePage === "Orders" || activePage === "Customers") ? (
        <div className="error-banner" role="alert">
          {appError} <button className="secondary-button" type="button" onClick={refresh}>Retry</button>
        </div>
      ) : null}
      {page}
    </AppLayout>
  );
}
