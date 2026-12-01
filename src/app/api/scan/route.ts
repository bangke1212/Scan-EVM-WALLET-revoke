import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { scanAddress } from "@/lib/scan";

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      address?: unknown;
      chains?: unknown;
    };
    const address = typeof body.address === "string" ? body.address : "";
    const chains = Array.isArray(body.chains)
      ? body.chains.filter((c): c is string => typeof c === "string")
      : undefined;

    const summary = await scanAddress(address, chains);
    return NextResponse.json(summary);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Scan gagal tanpa keterangan";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
