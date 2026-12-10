import { ReportQuerySchema } from "@/src/contracts/api/panel";
import { route } from "@/src/server/http";
import { panelReport, reportCsv } from "@/src/server/reports";

export const GET = route({ auth: "staff", query: ReportQuerySchema, handler: async (query, ctx) => {
  const report = await panelReport(ctx, query.month, ctx.session);
  if (query.format === "csv") return new Response(reportCsv(report), { headers: {
    "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="raport-pilotazu-${query.month}.csv"`,
    "x-content-type-options": "nosniff",
  } });
  return report;
} });
