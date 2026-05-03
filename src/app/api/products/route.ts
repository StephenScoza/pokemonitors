import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError } from "zod";

import { prisma } from "@/lib/db";
import { toProductDto, toProductDtos } from "@/lib/productDto";
import { productCreateSchema } from "@/lib/validation";

export async function GET() {
  const products = await prisma.product.findMany({
    orderBy: {
      updatedAt: "desc"
    }
  });

  return NextResponse.json({
    products: toProductDtos(products)
  });
}

export async function POST(request: Request) {
  try {
    const body = productCreateSchema.parse(await request.json());
    const product = await prisma.product.create({
      data: body
    });

    return NextResponse.json(
      {
        product: toProductDto(product)
      },
      {
        status: 201
      }
    );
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

    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json(
        {
          error: "A tracked product with this URL already exists."
        },
        {
          status: 409
        }
      );
    }

    throw error;
  }
}
