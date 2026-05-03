import { PrismaClient, ProductStatus } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  await prisma.product.upsert({
    where: {
      url: "https://www.pokemoncenter.com/product/100-10004/pokemon-tcg-scarlet-and-violet-151-ultra-premium-collection"
    },
    update: {},
    create: {
      name: "Pokemon TCG: Scarlet and Violet 151 Ultra-Premium Collection",
      url: "https://www.pokemoncenter.com/product/100-10004/pokemon-tcg-scarlet-and-violet-151-ultra-premium-collection",
      source: "pokemon-center",
      retailer: "Pokemon Center US",
      sku: "100-10004",
      price: "119.99",
      status: ProductStatus.UNKNOWN,
      watchCount: 42,
      isHot: true,
      isNewRelease: false,
      monitorIntervalMinutes: 30
    }
  });

  await prisma.product.upsert({
    where: {
      url: "https://www.pokemoncenter.com/product/186-85625/pokemon-tcg-scarlet-and-violet-prismatic-evolutions-pokemon-center-elite-trainer-box"
    },
    update: {},
    create: {
      name: "Pokemon TCG: Scarlet and Violet Prismatic Evolutions Pokemon Center Elite Trainer Box",
      url: "https://www.pokemoncenter.com/product/186-85625/pokemon-tcg-scarlet-and-violet-prismatic-evolutions-pokemon-center-elite-trainer-box",
      source: "pokemon-center",
      retailer: "Pokemon Center US",
      sku: "186-85625",
      price: "59.99",
      status: ProductStatus.UNKNOWN,
      watchCount: 35,
      isHot: false,
      isNewRelease: true,
      monitorIntervalMinutes: 30
    }
  });
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
