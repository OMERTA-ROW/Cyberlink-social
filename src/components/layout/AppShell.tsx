import { ReactNode, createContext, useContext, useEffect, useRef, useState, useCallback, useMemo } from "react";
import GlobalComposer from "@/components/layout/GlobalComposer";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  Home,
  LayoutDashboard,
  User,
  Radio,
  Gamepad2,
  Globe,
  DollarSign,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  PlusSquare,
  Link2,
  BadgeCheck,
  Orbit,
  MonitorSmartphone,
  MessageSquare,
  Clapperboard,
  Plug,
  LineChart,
  Pickaxe,
  TerminalSquare,
  ShoppingBag,
  ArrowLeft,
  Shield,
  FileText,
  Image,
  ArrowLeftRight,
  Megaphone,
  Menu,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import RightRail from "@/components/layout/RightRail";
import SidebarAuthButton from "@/components/layout/SidebarAuthButton";
import ProfileMenu from "@/components/layout/ProfileMenu";
import AllSeeingEye from "@/components/space/AllSeeingEye";
import { useFloatingWindowsContext } from "@/providers/FloatingWindowsProvider";
import { getRouteMeta, getRouteMetaByPath } from "@/lib/appRoutes";

interface NavItem {
  title: string;
  url: string;
  icon: typeof Home;
}

/** The everyday basics stay flat; everything else lives in a group below. */
const primaryNav: NavItem[] = [
  { title: "Home", url: "/", icon: Home },
  { title: "Dashboard", url: "/dashboard", icon: LayoutDashboard },
  { title: "Profile", url: "/profile", icon: User },
  { title: "Messages", url: "/messages", icon: MessageSquare },
];

interface NavGroup {
  title: string;
  icon: typeof Home;
  items: NavItem[];
}

const navGroups: NavGroup[] = [
  {
    title: "Create",
    icon: Radio,
    items: [
      { title: "Studio", url: "/studio", icon: Radio },
      { title: "Movie Theater", url: "/theater", icon: Clapperboard },
      { title: "Connections", url: "/integrations", icon: Plug },
    ],
  },
  {
    title: "Markets",
    icon: DollarSign,
    items: [
      { title: "Shop", url: "/shop", icon: ShoppingBag },
      { title: "Trading", url: "/trading", icon: LineChart },
      { title: "Exchange", url: "/exchange", icon: ArrowLeftRight },
      { title: "Monetization", url: "/monetization", icon: DollarSign },
      { title: "Advertise", url: "/advertise", icon: Megaphone },
      { title: "Miners", url: "/miners", icon: Pickaxe },
    ],
  },
  {
    title: "Worlds",
    icon: Globe,
    items: [
      { title: "Arena", url: "/cyber-arena", icon: Gamepad2 },
      { title: "CyberWorld", url: "/cyber-world", icon: Globe },
      { title: "Terminal", url: "/terminal", icon: TerminalSquare },
    ],
  },
  {
    title: "Support",
    icon: Shield,
    items: [
      { title: "Security", url: "/security", icon: Shield },
      { title: "Guidelines", url: "/community-guidelines", icon: FileText },
      { title: "Verification", url: "/verification", icon: BadgeCheck },
      { title: "Backgrounds", url: "/backgrounds", icon: Image },
      { title: "Voyage", url: "/voyage", icon: Orbit },
    ],
  },
];


/** Small collapse toggle state persisted per panel, same treatment as Quick Access. */
export const usePanelCollapse = (storageKey: string) => {
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem(storageKey) === "true";
  });
  const toggle = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(storageKey, String(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, [storageKey]);
  return { collapsed, toggle };
};

const mobileNav: NavItem[] = [
  { title: "Home", url: "/", icon: Home },
  { title: "Arena", url: "/cyber-arena", icon: Gamepad2 },
  { title: "Dashboard", url: "/dashboard", icon: LayoutDashboard },
  { title: "Profile", url: "/profile", icon: User },
];

interface AppShellProps {
  children: ReactNode;
  /** Content for the right rail. Defaults to the standard discovery rail. */
  rightRail?: ReactNode;
  onCreatePost?: () => void;
  /** Sticky sub-header rendered above the scrolling feed (e.g. tabs). */
  centerHeader?: ReactNode;
  /** Override the route registry's page title. */
  title?: string;
  /** Override the route registry's one-line description. */
  description?: string;
  /** Controls rendered beside the shared page heading. */
  actions?: ReactNode;
  /** Hide the shared heading for purpose-built screens that render it themselves. */
  hidePageHeader?: boolean;
}

interface PageHeaderOverride {
  title?: string;
  description?: string;
}

interface AppShellContextValue {
  inside: boolean;
  setHeader: (value: PageHeaderOverride) => void;
}

const AppShellContext = createContext<AppShellContextValue>({ inside: false, setHeader: () => {} });
export const useInsideAppShell = () => useContext(AppShellContext).inside;

/**
 * Lets a page rendered inside the shared shell supply the one primary heading
 * (used for dynamic titles such as a product, store or member name) instead of
 * printing a second heading of its own.
 */
export const usePageHeader = (title?: string, description?: string) => {
  const { setHeader } = useContext(AppShellContext);
  useEffect(() => {
    setHeader({ title, description });
    return () => setHeader({});
  }, [setHeader, title, description]);
};


/** One collapsible group of secondary destinations; open state is remembered. */
const NavGroupBlock = ({ group }: { group: NavGroup }) => {
  const { collapsed, toggle } = usePanelCollapse(`cyberlink:nav-group-${group.title.toLowerCase()}`);
  return (
    <div className="pt-1">
      <button
        onClick={toggle}
        aria-expanded={!collapsed}
        className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground transition-colors hover:text-foreground justify-center xl:justify-start"
        title={group.title}
      >
        <group.icon className="h-4 w-4 shrink-0 xl:hidden" />
        <span className="hidden xl:inline">{group.title}</span>
        <ChevronDown
          className={cn("ml-auto hidden h-3.5 w-3.5 transition-transform xl:block", collapsed && "-rotate-90")}
        />
      </button>
      {!collapsed &&
        group.items.map((item) => (
          <NavLink
            key={item.url}
            to={item.url}
            className={({ isActive }) =>
              cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors justify-center xl:justify-start",
                isActive
                  ? "text-primary [text-shadow:0_0_10px_hsl(var(--primary)/0.8)]"
                  : "text-muted-foreground hover:text-primary hover:[text-shadow:0_0_10px_hsl(var(--primary)/0.75)]",
              )
            }
            title={item.title}
          >
            <item.icon className="h-5 w-5 shrink-0" />
            <span className="hidden xl:inline">{item.title}</span>
          </NavLink>
        ))}
    </div>
  );
};

const scrollPositions = new Map<string, number>();


const AppShellFrame = ({
  children,
  rightRail,
  onCreatePost,
  centerHeader,
  title,
  description,
  actions,
  hidePageHeader = false,
}: AppShellProps) => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const scrollRef = useRef<HTMLDivElement>(null);
  const { desktop, toggleDesktop } = useFloatingWindowsContext();
  const onSpaceDesktop = desktop === "space";
  const leftPanel = usePanelCollapse("cyberlink:panel-left-collapsed");
  const rightPanel = usePanelCollapse("cyberlink:panel-right-collapsed");
  const route = getRouteMeta(pathname);
  const parent = route?.parent ? getRouteMetaByPath(route.parent) : undefined;
  const [override, setOverride] = useState<PageHeaderOverride>({});
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const setHeader = useCallback((value: PageHeaderOverride) => setOverride(value), []);
  const shellContext = useMemo(() => ({ inside: true, setHeader }), [setHeader]);
  const pageTitle = title ?? override.title ?? route?.title;
  const pageDescription = description ?? override.description ?? route?.description;


  // Restore the centre column scroll position per route, and remember it on leave.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const desired = scrollPositions.get(pathname) ?? 0;
    let restoring = desired > 0;
    const restore = () => {
      if (!restoring) return;
      el.scrollTop = desired;
      if (el.scrollHeight - el.clientHeight >= desired) restoring = false;
    };
    el.scrollTop = desired;
    const observer = new ResizeObserver(restore);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    const cancelRestore = () => {
      restoring = false;
      scrollPositions.set(pathname, el.scrollTop);
    };
    const onScroll = () => { if (!restoring) scrollPositions.set(pathname, el.scrollTop); };
    el.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("wheel", cancelRestore, { passive: true });
    el.addEventListener("touchstart", cancelRestore, { passive: true });
    el.addEventListener("pointerdown", cancelRestore, { passive: true });
    el.addEventListener("keydown", cancelRestore);
    return () => {
      // A shorter next route can clamp scrollTop before cleanup runs.
      // Keep the last observed user position rather than that clamped value.
      if (restoring) scrollPositions.set(pathname, desired);
      observer.disconnect();
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("wheel", cancelRestore);
      el.removeEventListener("touchstart", cancelRestore);
      el.removeEventListener("pointerdown", cancelRestore);
      el.removeEventListener("keydown", cancelRestore);
    };
  }, [pathname]);

  return (
    <AppShellContext.Provider value={shellContext}>
    <div className="h-[100dvh] flex flex-col overflow-hidden bg-transparent">
      {/* Fixed top header */}
      <header className="h-16 shrink-0 z-40 border-b border-border/60 bg-card/60 backdrop-blur-xl">
        <div className="w-full h-full px-4 sm:px-5 lg:px-6 flex items-center justify-between gap-3">
          <button
            onClick={() => navigate("/")}
            className="flex items-center gap-2 shrink-0"
            aria-label="Cyber Link home"
          >
            <Link2 className="w-7 h-7 text-primary text-glow" />
            <span className="text-xl font-bold text-primary text-glow hidden sm:inline">Cyber Link</span>
          </button>

          <div className="ml-auto flex items-center gap-1 sm:gap-2">

            <Button
              variant="ghost"
              size="icon"
              className="text-foreground hover:text-primary"
              title="Get verified"
              onClick={() => navigate("/verification")}
            >
              <BadgeCheck className="w-5 h-5" />
            </Button>
            {onCreatePost && (
              <Button onClick={onCreatePost} className="gap-2 glow-primary">
                <PlusSquare className="w-4 h-4" />
                <span className="hidden sm:inline">Post</span>
              </Button>
            )}
            <ProfileMenu />
            <Button
              variant="ghost"
              size="icon"
              className="text-foreground hover:text-primary"
              title={onSpaceDesktop ? "Back to main desktop" : "Solar system desktop"}
              aria-label={onSpaceDesktop ? "Back to main desktop" : "Solar system desktop"}
              aria-pressed={onSpaceDesktop}
              onClick={toggleDesktop}
            >
              {onSpaceDesktop ? <MonitorSmartphone className="w-5 h-5" /> : <Orbit className="w-5 h-5" />}
            </Button>
            <AllSeeingEye />
          </div>
        </div>
      </header>

      {/* Three column body */}
      <div
        className={cn(
          "flex-1 min-h-0 w-full flex gap-0 lg:gap-6 px-0 md:px-4 lg:px-5 overflow-x-hidden",
          onSpaceDesktop && "hidden",
        )}
      >
        {/* Left sidebar — fluid, collapses to icons on smaller screens */}
        <aside
          className={cn(
            "hidden md:flex shrink-0 flex-col overflow-y-auto overscroll-contain py-4 border-r border-border/40 bg-card/35 backdrop-blur-xl [scrollbar-gutter:stable] transition-[width] duration-200",
            leftPanel.collapsed
              ? "md:w-[52px] md:min-w-[52px]"
              : "md:w-[6%] md:min-w-[68px] xl:w-[18%] xl:min-w-[200px] xl:max-w-[280px]",
          )}
        >
          <div className={cn("flex px-2 pb-2", leftPanel.collapsed ? "justify-center" : "justify-center xl:justify-end")}>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground hover:text-primary"
              onClick={leftPanel.toggle}
              aria-expanded={!leftPanel.collapsed}
              title={leftPanel.collapsed ? "Expand menu" : "Collapse menu"}
            >
              {leftPanel.collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </Button>
          </div>
          <nav className={cn("flex-col gap-1 px-2", leftPanel.collapsed ? "hidden" : "flex")}>
            {primaryNav.map((item) => (
              <NavLink
                key={item.url}
                to={item.url}
                end={item.url === "/"}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                    "justify-center xl:justify-start",
                    isActive
                      ? "text-primary [text-shadow:0_0_10px_hsl(var(--primary)/0.8)]"
                      : "text-muted-foreground hover:text-primary hover:[text-shadow:0_0_10px_hsl(var(--primary)/0.75)]",
                  )
                }
                title={item.title}
              >
                <item.icon className="w-5 h-5 shrink-0" />
                <span className="hidden xl:inline">{item.title}</span>
              </NavLink>
            ))}

            {navGroups.map((group) => (
              <NavGroupBlock key={group.title} group={group} />
            ))}
            <SidebarAuthButton collapsed={leftPanel.collapsed} />
          </nav>

        </aside>

        {/* Centre column — the only scrolling region on desktop */}
        <div className="flex-1 min-w-0 flex flex-col">
          {centerHeader && (
            <div className="shrink-0 border-b border-border/40 bg-card/50 backdrop-blur-xl">
              {centerHeader}
            </div>
          )}
          <main
            ref={scrollRef}
            data-app-scroll
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain [scrollbar-gutter:stable] px-4 sm:px-6 lg:px-8 py-6 pb-24 md:pb-10"
          >
            <div className="w-full">
              {!hidePageHeader && pageTitle && (
                <header className="mb-6 border-b border-border/50 pb-4">
                  <div className="mb-2 flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
                    {pathname !== "/" && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 shrink-0"
                        onClick={() => navigate(-1)}
                        aria-label="Go back"
                      >
                        <ArrowLeft className="h-4 w-4" />
                      </Button>
                    )}
                    <Link to="/" className="hover:text-primary">Home</Link>
                    {parent && parent.path !== "/" && (
                      <>
                        <span aria-hidden>/</span>
                        <Link to={parent.path} className="hover:text-primary">{parent.title}</Link>
                      </>
                    )}
                    {pathname !== "/" && (
                      <>
                        <span aria-hidden>/</span>
                        <span className="truncate text-foreground">{pageTitle}</span>
                      </>
                    )}
                  </div>
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div className="min-w-0">
                      <h1 className="hologram-title text-3xl font-bold sm:text-4xl">{pageTitle}</h1>
                      {pageDescription && <p className="mt-1 text-sm text-muted-foreground">{pageDescription}</p>}
                    </div>
                    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
                  </div>
                </header>
              )}
              <div className="app-shell-page-body">
                <GlobalComposer />
                {children}
              </div>
            </div>
          </main>
        </div>

        {/* Right sidebar — fluid */}
        <aside
          className={cn(
            "hidden lg:block shrink-0 overflow-y-auto overscroll-contain py-6 border-l border-border/40 bg-card/35 backdrop-blur-xl px-4 [scrollbar-gutter:stable] transition-[width] duration-200",
            rightPanel.collapsed ? "w-[52px] min-w-[52px] px-1" : "w-[24%] min-w-[260px] max-w-[380px]",
          )}
        >
          <div className={cn("flex pb-2", rightPanel.collapsed ? "justify-center" : "justify-start")}>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground hover:text-primary"
              onClick={rightPanel.toggle}
              aria-expanded={!rightPanel.collapsed}
              title={rightPanel.collapsed ? "Expand panel" : "Collapse panel"}
            >
              {rightPanel.collapsed ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </Button>
          </div>
          {!rightPanel.collapsed && (rightRail ?? <RightRail />)}
        </aside>
      </div>

      {/* Mobile bottom nav */}
      <nav className={cn(onSpaceDesktop && "hidden", "md:hidden fixed bottom-0 left-0 right-0 z-50 h-16 border-t border-border/60 bg-card/80 backdrop-blur-xl flex items-center justify-around")}>
        {mobileNav.map((item) => (
          <NavLink
            key={item.url}
            to={item.url}
            end={item.url === "/"}
            className={({ isActive }) =>
              cn(
                "flex flex-col items-center gap-0.5 text-[11px] px-3 py-1.5 rounded-md",
                isActive ? "text-primary" : "text-muted-foreground",
              )
            }
          >
            <item.icon className="w-5 h-5" />
            {item.title}
          </NavLink>
        ))}
        {onCreatePost && (
          <button
            onClick={onCreatePost}
            className="flex flex-col items-center gap-0.5 text-[11px] text-primary px-3 py-1.5"
          >
            <PlusSquare className="w-5 h-5" />
            Post
          </button>
        )}
        <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
          <SheetTrigger asChild>
            <button
              aria-label="Open menu"
              className="flex flex-col items-center gap-0.5 text-[11px] px-3 py-1.5 rounded-md text-muted-foreground"
            >
              <Menu className="w-5 h-5" />
              More
            </button>
          </SheetTrigger>
          <SheetContent side="right" className="w-[85vw] max-w-sm overflow-y-auto">
            <SheetHeader>
              <SheetTitle>Menu</SheetTitle>
            </SheetHeader>
            <nav aria-label="Mobile menu" className="mt-4 flex flex-col gap-4">
              {[{ title: "Main", icon: Home, items: primaryNav }, ...navGroups].map((group) => (
                <div key={group.title}>
                  <p className="mb-1 px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group.title}</p>
                  {group.items.map((item) => (
                    <NavLink
                      key={item.url}
                      to={item.url}
                      end={item.url === "/"}
                      onClick={() => setMobileMenuOpen(false)}
                      className={({ isActive }) =>
                        cn(
                          "flex items-center gap-3 rounded-lg px-2 py-2 text-sm",
                          isActive ? "text-primary" : "text-foreground hover:text-primary",
                        )
                      }
                    >
                      <item.icon className="h-4 w-4" />
                      {item.title}
                    </NavLink>
                  ))}
                </div>
              ))}
              <div onClick={() => setMobileMenuOpen(false)}>
                <SidebarAuthButton />
              </div>
            </nav>
          </SheetContent>
        </Sheet>
      </nav>
    </div>
    </AppShellContext.Provider>
  );
};

const AppShell = (props: AppShellProps) => {
  const nested = useInsideAppShell();
  if (nested) return <>{props.children}</>;
  return <AppShellFrame {...props} />;
};

export default AppShell;
