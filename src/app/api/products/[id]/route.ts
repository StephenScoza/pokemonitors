import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError } from "zod";

import { prisma } from "@/lib/db";
import { toProductDto } from "@/lib/productDto";
import { productPatchSchema } from "@/lib/validation";

type RouteContext = {
  params: {
    id: string;
  };
};

export async function PATCH(request: Request, { params }: RouteContext) {
  try {
    const body = productPatchSchema.parse(await request.json());
    const product = await prisma.product.update({
      where: {
        id: params.id
      },
      data: body
    });

    return NextResponse.json({
      product: toProductDto(product)
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          error: error.flatten()
        },
        {
          status: 400
        }
      );
    }

    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return NextResponse.json(
        {
          error: "Product not found."
        },
        {
          status: 404
        }
      );
    }

    throw error;
  }
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  try {
    await prisma.product.delete({
      where: {
        id: params.id
      }
    });

    return NextResponse.json({
      ok: true
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return NextResponse.json(
        {
          error: "Product not found."
        },
        {
          status: 404
        }
      );
    }

    throw error;
  }
}
