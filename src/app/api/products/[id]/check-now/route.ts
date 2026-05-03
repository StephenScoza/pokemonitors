import { NextResponse } from "next/server";

import { toProductDto } from "@/lib/productDto";
import { checkProductById } from "@/services/productMonitor";

type RouteContext = {
  params: {
    id: string;
  };
};

export async function POST(_request: Request, { params }: RouteContext) {
  try {
    const result = await checkProductById(params.id, {
      manual: true
    });

    return NextResponse.json({
      ...result,
      product: toProductDto(result.product)
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Check failed.";
    const status = message.includes("was not found") ? 404 : 500;

    return NextResponse.json(
      {
        error: message
      },
      {
        status
      }
    );
  }
}
