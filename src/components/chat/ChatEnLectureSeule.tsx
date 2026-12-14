import { Eye, SearchX } from "lucide-react";
import { InfoBox } from "@/components/ui/InfoBox";
import { allAccounts } from "@/lib/store/accounts";
import type { Session } from "@/lib/store/sessions";
import { instance } from "@/lib/instance";
import { lienChatEnAttente } from "@/lib/lienChat";
import { t, tf } from "@/lib/i18n";

/**
 * À la place de la zone de saisie, dans le Chat d'une autre personne
 * (14/12/2026). Un Chat partagé se lit sans s'écrire : l'instance refuse
 * toute écriture d'une personne qui n'en est pas propriétaire
 * (gateway/src/authz.ts, `lectureSeule`), et l'écran le dit au lieu de
 * laisser taper une question qui ne serait enregistrée nulle part.
 */
export function ChatEnLectureSeule({ session }: { session: Session }) {
  const proprietaire = allAccounts().find((a) => a.id === session.ownerId)?.fullName;
  return (
    <InfoBox tone="muted" leading={<Eye size={15} strokeWidth={1.75} />}>
      {proprietaire
        ? tf("Ce Chat vous est partagé par {0} : vous le lisez sans pouvoir y écrire. Pour poursuivre la conversation, ouvrez un nouveau Chat.", proprietaire)
        : t("Ce Chat vous est partagé : vous le lisez sans pouvoir y écrire. Pour poursuivre la conversation, ouvrez un nouveau Chat.")}
    </InfoBox>
  );
}

/**
 * Le Chat demandé par l'adresse (un lien `helix://chat`, une notification)
 * n'est pas dans la liste de la personne. L'instance ne le lui envoie pas :
 * supprimé, jamais partagé, ou pas encore relu. On ne distingue pas les cas,
 * l'instance n'en dit pas plus (c'est voulu : un identifiant ne révèle rien).
 * Le lien venait d'une autre instance : on le dit aussi.
 */
export function ChatIntrouvable({ chat }: { chat: string }) {
  const lien = lienChatEnAttente();
  let ici = "";
  try {
    ici = new URL(instance().url).origin;
  } catch {
    ici = instance().url;
  }
  const ailleurs = lien && lien.chat === chat && lien.adresse !== ici ? lien.adresse : null;
  return (
    <InfoBox tone="muted" className="mb-3" leading={<SearchX size={15} strokeWidth={1.75} />}>
      {t("Ce Chat n'est pas dans votre liste : il a été supprimé, ou il ne vous est pas partagé. S'il vient de vous être partagé, il apparaîtra dans quelques secondes.")}
      {ailleurs && (
        <>
          {" "}
          {tf("Le lien vient de l'instance {0}, et ce poste est rattaché à {1}.", ailleurs, ici)}
        </>
      )}
    </InfoBox>
  );
}
