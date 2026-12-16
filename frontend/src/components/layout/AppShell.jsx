import { useState, useEffect, useRef, useCallback } from "react";
import { Capacitor } from "@capacitor/core";
import { App as CapacitorApp } from "@capacitor/app";
import Topbar, { WorkspaceBrand } from "./Topbar.jsx";
import MobileNav from "./MobileNav.jsx";
import DashboardPage from "../../pages/DashboardPage.jsx";
import MorePage from "../../pages/MorePage.jsx";
import NewSHBill from "../../modules/NewSHBill.jsx";
import SHCustomers from "../../modules/SHCustomers.jsx";
import NewGIBill from "../../modules/NewGi.jsx";
import GICustomer from "../../modules/GICustomer.jsx";
import GIHistory from "../../modules/GIHistory.jsx";
import GIStatistics from "../../modules/GIStatistics.jsx";
import DailyAccounts from "../../modules/DailyAccounts.jsx";
import WhatsAppChats from "../../modules/WhatsAppChats.jsx";

const pageTitles = {
  Overview: "Dashboard",
  "New SH Bill": "Create sales bill",
  "SH Customers": "Sales customers",
  "New GI": "New Girvi account",
  "GI Customers": "Active Girvi accounts",
  "GI History": "Girvi history",
  "GI Statistics": "Girvi statistics",
  DailyAccounts: "Daily accounts",
  "WhatsApp Chats": "WhatsApp Customer Support",
  More: "More modules",
};

const navigationGroups = [
  { label: "Workspace", items: [["Overview", "⌂", "Dashboard"]] },
  {
    label: "Sales",
    items: [
      ["New SH Bill", "＋", "New SH Bill"],
      ["SH Customers", "♙", "SH Customers"],
    ],
  },
  {
    label: "Girvi",
    items: [
      ["New GI", "◇", "New GI"],
      ["GI Customers", "♧", "GI Customers"],
      ["GI History", "◷", "GI History"],
      ["GI Statistics", "▥", "GI Statistics"],
    ],
  },
  {
    label: "Operations",
    items: [
      ["DailyAccounts", "✎", "Daily Accounts"],
      ["WhatsApp Chats", "☏", "WhatsApp Chats"],
    ],
  },
];

export default function AppShell({ user, onLogout }) {
  const [active, setActive] = useState("Overview");

  const navigationStack = useRef(["Overview"]);

  const navigate = useCallback((name) => {
    if (!name) return;

    setActive((prev) => {
      if (prev === name) return prev;
      navigationStack.current = [...navigationStack.current, name];
      return name;
    });

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  }, []);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let backButtonListener;
    let mounted = true;

    const setupBackButton = async () => {
      const listener = await CapacitorApp.addListener("backButton", () => {
        const stack = navigationStack.current;

        if (stack.length > 1) {
          stack.pop();
          const previousPage = stack[stack.length - 1];
          setActive(previousPage);
          window.scrollTo({
            top: 0,
            behavior: "smooth",
          });
          return;
        }

        CapacitorApp.exitApp();
      });

      if (mounted) {
        backButtonListener = listener;
      } else {
        listener.remove();
      }
    };

    setupBackButton();

    return () => {
      mounted = false;
      if (backButtonListener) {
        backButtonListener.remove();
      }
    };
  }, []);

  const content = {
    Overview: <DashboardPage onNavigate={navigate} />,
    "New SH Bill": <NewSHBill onNavigate={navigate} />,
    "SH Customers": <SHCustomers />,
    "New GI": <NewGIBill />,
    "GI Customers": <GICustomer />,
    "GI History": <GIHistory />,
    "GI Statistics": <GIStatistics />,
    "DailyAccounts": <DailyAccounts />,
    "WhatsApp Chats": <WhatsAppChats />,
    More: <MorePage onNavigate={navigate} onLogout={onLogout} user={user} />,
  }[active];

  return (
    <div className="app-frame workspace-frame">
      <aside className="workspace-rail">
        <WorkspaceBrand />
        <nav className="workspace-nav" aria-label="Main navigation">
          {navigationGroups.map(({ label, items }) => (
            <div className="workspace-nav-group" key={label}>
              <span className="workspace-nav-label">{label}</span>
              {items.map(([name, icon, label]) => (
                <button
                  key={name}
                  type="button"
                  className="workspace-nav-item"
                  aria-current={active === name ? "page" : undefined}
                  onClick={() => navigate(name)}
                >
                  <span className="workspace-nav-icon" aria-hidden="true">{icon}</span>
                  {label}
                </button>
              ))}
            </div>
          ))}
        </nav>
      </aside>
      <div className="app-main workspace-main">
        <Topbar user={user} title={pageTitles[active] || active} onLogout={onLogout} />
        <main className={`page-stage ${active === "Overview" ? "overview-stage" : "module-stage"}`}>
          <div className="module-host">{content}</div>
        </main>
        <MobileNav active={active} onNavigate={navigate} />
      </div>
    </div>
  );
}
