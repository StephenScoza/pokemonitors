import type { Prisma, Product } from "@prisma/client";

export type ProductDto = Omit<Product, "price"> & {
  price: string | null;
};

export type ProductWithRelations = Prisma.ProductGetPayload<{
  include: {
    scoreHistory: {
      orderBy: {
        createdAt: "desc";
      };
      take: 10;
    };
  };
}>;

export function toProductDto(product: Product): ProductDto {
  return {
    ...product,
    price: product.price?.toString() ?? null
  };
}

export function toProductDtos(products: Product[]) {
  return products.map(toProductDto);
}
