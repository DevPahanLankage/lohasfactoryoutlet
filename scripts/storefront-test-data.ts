import { randomUUID } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";

/** Isolated PostgreSQL fixtures only. Never invoked by application or seed scripts. */
export async function seedStorefrontTestData(db: PGlite) {
  const id = () => randomUUID();
  const clothing = id(),
    polos = id(),
    accessories = id(),
    brand = id(),
    product = id(),
    wallet = id(),
    draft = id(),
    black = id(),
    white = id(),
    hidden = id(),
    s = id(),
    m = id(),
    l = id();
  await db.query(
    "insert into public.categories(id,name,slug,is_active) values($1,'Clothing','clothing',true),($2,'Accessories','accessories',true)",
    [clothing, accessories],
  );
  await db.query(
    "insert into public.categories(id,parent_id,name,slug,is_active) values($1,$2,'Polos','polos',true)",
    [polos, clothing],
  );
  await db.query(
    "insert into public.brands(id,name,slug,is_active) values($1,'Fixture label','fixture-label',true)",
    [brand],
  );
  await db.query(
    `insert into public.products(id,brand_id,name,slug,status,base_price,discounted_price,is_featured,description) values
 ($1,$4,'Everyday cotton polo','everyday-cotton-polo','active',2500,2000,true,'A manually described cotton polo, with a relaxed everyday fit.'),
 ($2,$4,'Everyday wallet','everyday-wallet','active',4000,null,false,'A compact accessory.'),
 ($3,$4,'Secret draft jacket','secret-draft-jacket','draft',9000,null,false,'Private description')`,
    [product, wallet, draft, brand],
  );
  await db.query(
    "insert into public.product_categories(product_id,category_id) values($1,$2),($3,$4)",
    [product, polos, wallet, accessories],
  );
  await db.query(
    "insert into public.product_colours(id,product_id,name,hex_code,sort_order) values($1,$4,'Black','#222222',0),($2,$4,'White','#f6f5f0',1),($3,$5,'Hidden','#aaaaaa',0)",
    [black, white, hidden, product, draft],
  );
  await db.query(
    "insert into public.sizes(id,name,sort_order) values($1,'S',1),($2,'M',2),($3,'L',3)",
    [s, m, l],
  );
  const variants = [];
  for (const [colour, size, stock] of [
    [black, s, 1],
    [black, m, 0],
    [white, m, 3],
    [white, l, 2],
  ] as const) {
    const variant = id();
    await db.query(
      "insert into public.product_variants(id,product_id,colour_id,size_id,sku,is_active) values($1,$2,$3,$4,$5,true)",
      [variant, product, colour, size, `FIXTURE-${variant}`],
    );
    await db.query(
      "insert into public.inventory(variant_id,stock_on_hand) values($1,$2)",
      [variant, stock],
    );
    variants.push(variant);
  }
  const images = [
    { id: id(), colour: black, alt: "Black polo front" },
    { id: id(), colour: white, alt: "White polo front" },
    { id: id(), colour: null, alt: "Polo fabric detail" },
    { id: id(), colour: hidden, alt: "Hidden draft image" },
  ];
  for (const [i, image] of images.entries())
    await db.query(
      "insert into public.product_images(id,product_id,colour_id,storage_path,alt_text,sort_order,is_main) values($1,$2,$3,$4,$5,$6,$7)",
      [
        image.id,
        i === 3 ? draft : product,
        image.colour,
        `${i === 3 ? draft : product}/${image.id}.webp`,
        image.alt,
        i,
        i === 0,
      ],
    );
  const activeBanner = id(),
    expiredBanner = id(),
    futureBanner = id();
  for (const [banner, start, end] of [
    [activeBanner, "now()-interval '1 day'", "now()+interval '1 day'"],
    [expiredBanner, "now()-interval '2 days'", "now()-interval '1 day'"],
    [futureBanner, "now()+interval '1 day'", "now()+interval '2 days'"],
  ] as const)
    await db.query(
      `insert into public.banners(id,title,alt_text,storage_path,link_path,is_active,starts_at,ends_at) values($1,'An everyday edit','An editorial detail',$2,'/shop',true,${start},${end})`,
      [banner, `${product}/banner.webp`],
    );
  return {
    product,
    wallet,
    draft,
    black,
    white,
    s,
    m,
    l,
    brand,
    clothing,
    polos,
    accessories,
    variants,
    images,
    activeBanner,
    expiredBanner,
    futureBanner,
  };
}
