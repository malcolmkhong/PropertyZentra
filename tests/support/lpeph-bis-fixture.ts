/**
 * [INPUT]: depends on Node http server and fixed test records
 * [OUTPUT]: exports LPEPH_FIXTURE and startLpephBisFixture for local flow tests
 * [POS]: test-only BIS stand-in; keeps verification tests deterministic while the app makes real HTTP calls
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { createServer, type Server } from "node:http";

export const LPEPH_FIXTURE = {
  negotiator: {
    name: "NUR AISYAH BINTI ALI",
    registrationNumber: "REN 90001",
    firm: "TEST REALTY",
    firmNo: "E (3) 9999",
    expiryYear: 2027,
  },
  member: {
    name: "AHMAD FAUZI BIN HASSAN",
    registrationNumber: "PEA9001",
    firm: "TEST REALTY",
    firmNo: "E (3) 9999",
  },
  firm: {
    name: "TEST REALTY",
    registrationNumber: "E (3) 9999",
  },
  inactiveNegotiator: {
    name: "INACTIVE AGENT",
    registrationNumber: "REN 90002",
  },
  failing: "REN 99999",
  unknown: "REN 88888",
} as const;

function normalizeKey(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function pageHtml(data: unknown[]): string {
  const payload = { component: "Public/Search", props: { items: { current_page: 1, data, total: data.length, per_page: 10 } } };
  return `<!doctype html><html><body><div id="app" data-page="${escapeAttr(JSON.stringify(payload))}"></div></body></html>`;
}

export async function startLpephBisFixture(): Promise<{ origin: string; stop: () => Promise<void> }> {
  let origin = "";
  const server: Server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (url.pathname === "/image/missing.jpg") {
      res.writeHead(404);
      res.end();
      return;
    }
    if (url.pathname !== "/search") {
      res.writeHead(404);
      res.end();
      return;
    }

    const category = url.searchParams.get("category") ?? "";
    const registrationNumber = (url.searchParams.get("registration_no") ?? "").trim();
    const key = normalizeKey(registrationNumber);

    if (key === "99999") {
      res.writeHead(503, { "Content-Type": "text/plain" });
      res.end("LPEPH unavailable");
      return;
    }

    let data: unknown[] = [];
    if (category === "negotiator") {
      if (key === "90001" || key === "REN90001") {
        data = [{
          id: 1,
          full_name: LPEPH_FIXTURE.negotiator.name,
          alias_name: "AISYAH",
          validity_status_html: '<span class="badge bg-success">Active</span> (2027)',
          negotiator_reg_no_license: LPEPH_FIXTURE.negotiator.registrationNumber,
          profilePictureRenPath: `${origin}/image/missing.jpg`,
          firm: { firm_name: LPEPH_FIXTURE.negotiator.firm, firm_registration_no: LPEPH_FIXTURE.negotiator.firmNo },
        }];
      } else if (key === "90002" || key === "REN90002") {
        data = [{
          id: 2,
          full_name: LPEPH_FIXTURE.inactiveNegotiator.name,
          alias_name: "INACTIVE",
          validity_status_html: '<span class="badge bg-secondary">NOT ACTIVE</span> (2025)',
          negotiator_reg_no_license: LPEPH_FIXTURE.inactiveNegotiator.registrationNumber,
          firm: { firm_name: LPEPH_FIXTURE.negotiator.firm, firm_registration_no: LPEPH_FIXTURE.negotiator.firmNo },
        }];
      }
    } else if (category === "member") {
      if (key === "PEA9001") {
        data = [[{
          id: 3,
          name: LPEPH_FIXTURE.member.name,
          license_no: LPEPH_FIXTURE.member.registrationNumber,
          status: 1,
          firm: `${LPEPH_FIXTURE.member.firm} (${LPEPH_FIXTURE.member.firmNo})`,
          digital_ecard_url: `${origin}/digital-ecard/user/3`,
        }]];
      }
    } else if (category === "firm") {
      if (key === "E39999") {
        data = [{
          id: 4,
          firm_name: LPEPH_FIXTURE.firm.name,
          firm_registration_no: LPEPH_FIXTURE.firm.registrationNumber,
          status_id: 7,
        }];
      }
    }

    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(pageHtml(data));
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Could not start LPEPH fixture server");
  origin = `http://127.0.0.1:${address.port}`;

  return {
    origin,
    stop: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}
