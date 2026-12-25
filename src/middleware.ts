import { NextResponse, type NextRequest } from "next/server";
import { getProblemBySlug } from "@/lib/data/problems";

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname.startsWith("/studio/")) {
    const slugSegment = pathname.slice("/studio/".length).split("/")[0] ?? "";
    let decodedSlug = slugSegment;
    try {
      decodedSlug = decodeURIComponent(slugSegment);
    } catch {
      return NextResponse.rewrite(
        new URL("/__proofstep-not-found", request.url),
        { status: 404 }
      );
    }
    if (
      decodedSlug.length > 0 &&
      !getProblemBySlug(decodedSlug) &&
      !decodedSlug.startsWith("custom-")
    ) {
      return NextResponse.rewrite(
        new URL("/__proofstep-not-found", request.url),
        { status: 404 }
      );
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/studio/:path*"],
};
