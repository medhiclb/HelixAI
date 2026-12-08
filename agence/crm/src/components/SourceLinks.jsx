import React from "react";

const lienWeb = /(https?:\/\/[^\s<>"\x60]+)/gi;

function morceaux(texte) {
  return (texte || "").split(lienWeb).map((valeur, index) => {
    if (index % 2 === 0) return { texte: valeur };
    const lien = valeur.replace(/[.,;!?\])}]+$/, "");
    return { texte: valeur, lien, suffixe: valeur.slice(lien.length) };
  });
}

export function TexteAvecLiens({ texte }) {
  return morceaux(texte).map((partie, index) => partie.lien
    ? <React.Fragment key={index}><a href={partie.lien} target="_blank" rel="noopener noreferrer">{partie.lien}</a>{partie.suffixe}</React.Fragment>
    : partie.texte);
}

export function LiensDuCompteRendu({ texte }) {
  const liens = [...new Set(morceaux(texte).map(partie => partie.lien).filter(Boolean))];
  if (!liens.length) return null;
  return <ul className="note-source-list" aria-label="Liens du compte rendu">
    {liens.map(lien => {
      const gmail = /^https:\/\/mail\.google\.com\//i.test(lien);
      return <li key={lien}><a href={lien} target="_blank" rel="noopener noreferrer" title={lien}>
        {gmail ? "Ouvrir dans Gmail" : lien}
      </a></li>;
    })}
  </ul>;
}

export function LienGmail({ id, email }) {
  if (!id) return null;
  const compte = email ? "?authuser=" + encodeURIComponent(email) : "";
  const url = "https://mail.google.com/mail/" + compte + "#all/" + encodeURIComponent(id);
  return <a href={url} target="_blank" rel="noopener noreferrer">Ouvrir dans Gmail</a>;
}
