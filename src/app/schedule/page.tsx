import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { EventTable } from "@/components/EventTable";
import { EventCardList } from "@/components/EventCardList";
import { StatusBoard } from "@/components/StatusBoard";
import { CalendarMonthView } from "@/components/CalendarMonthView";
import { CalendarWeekView } from "@/components/CalendarWeekView";
import { getDepartments, getScheduleEvents } from "@/lib/events/queries";
import { todayInBangkok } from "@/lib/date";
import { upcomingAway } from "@/lib/leaves-view";
import { Calendar as CalendarIcon, CalendarDays, CalendarX2, Columns3, Filter, PlusCircle, Search, Table as TableIcon } from "lucide-react";

export const dynamic = "force-dynamic";

const STATUS_OPTIONS = [
  { value: "all", label: "ทุกสถานะ" },
  { value: "draft", label: "ร่าง" },
  { value: "published", label: "เผยแพร่" },
  { value: "completed", label: "เสร็จสิ้น" },
  { value: "canceled", label: "ยกเลิก" },
];

export default async function SchedulePage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string;
    departmentId?: string;
    search?: string;
    view?: "table" | "month" | "week" | "board";
    error?: string;
  }>;
}) {
  const sp = await searchParams;
  const view = sp.view ?? "table";
  const today = todayInBangkok();
  const filters = {
    status: sp.status ?? "all",
    departmentId: sp.departmentId ?? "all",
    search: sp.search ?? "",
  };

  const [events, departments, away] = await Promise.all([
    getScheduleEvents(filters),
    getDepartments(),
    upcomingAway(14),
  ]);

  const makeViewUrl = (newView: string) => {
    const params = new URLSearchParams();
    if (filters.status !== "all") params.set("status", filters.status);
    if (filters.departmentId !== "all") params.set("departmentId", filters.departmentId);
    if (filters.search) params.set("search", filters.search);
    params.set("view", newView);
    return `/schedule?${params.toString()}`;
  };

  return (
    <AppShell>
      {sp.error ? <div className="login-error">{sp.error}</div> : null}
      <header className="page-header">
        <div>
          <h1 className="page-title">ตารางงานประชาสัมพันธ์</h1>
          <p className="page-subtitle">
            ศูนย์กลางติดตามและจัดสรรงานประชาสัมพันธ์ เทศบาลนครนครสวรรค์ ({events.length} งาน)
          </p>
        </div>
        <Link className="button" href="/events/new">
          <PlusCircle size={18} aria-hidden="true" />
          เพิ่มงานใหม่
        </Link>
      </header>

      {/* 🏖 ใครลา 14 วันข้างหน้า (9 Dec 2026) — แจ้งลาใน Telegram พิมพ์ "ลา" */}
      {away.length ? (
        <div className="away-strip" role="note" style={{ margin: "0 0 12px", padding: "8px 12px", borderRadius: 10, background: "#fff7e6", border: "1px solid #f3d19e", color: "#7a4a00", fontSize: 14, lineHeight: 1.6 }}>
          <b>🏖 ลา/หยุด 14 วันข้างหน้า:</b>{" "}
          {away.map((a, i) => (
            <span key={`${a.personId}-${a.from}`}>
              {i ? " · " : ""}
              {a.name} {a.label}
            </span>
          ))}
        </div>
      ) : null}

      {/* Toolbar & View Switcher */}
      <div className="schedule-controls">
        <form className="toolbar" method="get" aria-label="Schedule filters" style={{ marginBottom: 0 }}>
          <input type="hidden" name="view" value={view} />
          <div className="search-box">
            <Search size={18} aria-hidden="true" />
            <input
              className="input"
              name="search"
              aria-label="ค้นหาชื่องาน"
              placeholder="ค้นหาชื่องาน"
              defaultValue={filters.search}
            />
          </div>
          <select className="select" name="status" aria-label="สถานะงาน" defaultValue={filters.status}>
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <select className="select" name="departmentId" aria-label="หน่วยงาน" defaultValue={filters.departmentId}>
            <option value="all">ทุกหน่วยงาน</option>
            {departments.map((department) => (
              <option key={department.id} value={department.id}>
                {department.name}
              </option>
            ))}
          </select>
          <button className="button secondary" type="submit">
            <Filter size={18} aria-hidden="true" />
            กรอง
          </button>
        </form>

        {/* View Switcher Buttons */}
        <div className="view-switch" role="group" aria-label="รูปแบบการแสดงตารางงาน">
          <Link
            href={makeViewUrl("table")}
            className={`button ${view === "table" ? "coral" : "secondary"}`}
          >
            <TableIcon size={16} aria-hidden="true" />
            ตาราง
          </Link>
          <Link
            href={makeViewUrl("month")}
            className={`button ${view === "month" ? "coral" : "secondary"}`}
          >
            <CalendarIcon size={16} aria-hidden="true" />
            รายเดือน
          </Link>
          <Link
            href={makeViewUrl("week")}
            className={`button ${view === "week" ? "coral" : "secondary"}`}
          >
            <CalendarDays size={16} aria-hidden="true" />
            รายสัปดาห์
          </Link>
          <Link
            href={makeViewUrl("board")}
            className={`button ${view === "board" ? "coral" : "secondary"}`}
          >
            <Columns3 size={16} aria-hidden="true" />
            บอร์ดสถานะ
          </Link>
        </div>
      </div>

      {events.length > 0 ? (
        view === "board" ? (
          <StatusBoard events={events} today={today} />
        ) : view === "month" ? (
          <CalendarMonthView events={events} />
        ) : view === "week" ? (
          <CalendarWeekView events={events} />
        ) : (
          <>
            {/* The table needs ~980px to stay readable; phones and iPad
                portrait get the same rows as day-grouped cards instead. */}
            <div className="only-wide">
              <EventTable events={events} />
            </div>
            <div className="only-narrow">
              <EventCardList
                events={events}
                groupByDate
                today={today}
                emptyText="ไม่พบงานตามเงื่อนไข"
              />
            </div>
          </>
        )
      ) : (
        <div className="panel empty-state">
          <CalendarX2 size={28} aria-hidden="true" />
          <strong>ไม่พบงานตามเงื่อนไข</strong>
          <p>ลองปรับตัวกรอง หรือกด “เพิ่มงาน” เพื่อบันทึกงานใหม่</p>
        </div>
      )}
    </AppShell>
  );
}
