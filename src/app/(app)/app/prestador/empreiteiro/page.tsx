import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getProfile } from "@/lib/auth";
import { EmpreiteiroForm } from "@/components/empreiteiros/EmpreiteiroForm";

export const dynamic = "force-dynamic";

/**
 * "Sou empreiteiro" — o mesmo anúncio, agora acessível pelo lado do prestador.
 *
 * Antes essa tela só existia dentro da área do contratante, então o
 * profissional que também tem empresa não tinha como anunciar sem trocar de
 * conta. A área é do dono do anúncio (`owner_id`), não do papel.
 */
export default async function PrestadorEmpreiteiroPage() {
  const supabase = await createClient();
  const { userId } = await getProfile();
  if (!userId) redirect("/login");

  const { data: cats } = await supabase.from("service_categories").select("id, name, slug").eq("hidden", false).order("name");
  const { data: listing } = await supabase
    .from("empreiteiros")
    .select("id, company_name, category_id, category_ids, handle, specialties, description, city, phone, whatsapp, subscription_active, subscription_until, logo_path")
    .eq("owner_id", userId)
    .maybeSingle();

  const portfolioUrlBase = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/portfolio/`;
  let photos: { id: string; image_path: string; media_type: string | null }[] = [];
  if (listing?.id) {
    const { data: ph } = await supabase
      .from("empreiteiro_items")
      .select("id, image_path, media_type")
      .eq("empreiteiro_id", listing.id)
      .order("created_at", { ascending: false });
    photos = (ph as any) ?? [];
  }

  return (
    <div className="max-w-2xl mx-auto">
      <Link href="/app/prestador/perfil" className="inline-flex items-center gap-1 text-sm text-gray hover:text-ink mb-4">
        <ArrowLeft className="h-4 w-4" /> Voltar ao perfil
      </Link>
      <div className="flex items-start justify-between gap-3 mb-1">
        <h1 className="text-2xl font-bold text-ink">{listing ? "Minha empresa" : "Anunciar minha empresa"}</h1>
        {listing?.handle && listing.subscription_active && (
          <Link
            href={`/e/${listing.handle}`}
            className="shrink-0 inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-black/10 text-sm font-semibold text-ink hover:bg-black/[0.03]"
          >
            Ver minha empresa <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>
      <p className="text-gray mb-5">
        Além dos seus serviços no Fixly, anuncie a sua empresa para quem procura mão de
        obra para obra inteira. Mensalidade, sem comissão por serviço.
      </p>
      <EmpreiteiroForm
        ownerId={userId}
        categories={(cats as any) ?? []}
        photos={photos}
        portfolioUrlBase={portfolioUrlBase}
        initial={
          listing
            ? {
                id: listing.id ?? null,
                company_name: listing.company_name ?? "",
                category_id: listing.category_id ?? null,
                category_ids: listing.category_ids ?? [],
                handle: listing.handle ?? "",
                specialties: listing.specialties ?? "",
                description: listing.description ?? "",
                city: listing.city ?? "",
                phone: listing.phone ?? "",
                whatsapp: listing.whatsapp ?? "",
                subscription_active: listing.subscription_active ?? false,
                subscription_until: listing.subscription_until ?? null,
                logo_path: listing.logo_path ?? null,
              }
            : null
        }
      />
    </div>
  );
}
