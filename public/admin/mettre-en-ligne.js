// Bouton « Mettre en ligne » de la barre du haut (voir index.html).
// Fichier a part : la CSP de /admin/ n'autorise que les scripts en ligne
// dont elle connait l'empreinte.
(function () {
  var bouton = document.getElementById("mettre-en-ligne");
  bouton.addEventListener("click", async function () {
    var user = window.netlifyIdentity && window.netlifyIdentity.currentUser();
    if (!user) return alert("Connectez-vous d’abord.");
    if (!confirm("Mettre en ligne toutes les modifications enregistrées ?\nCompte 15 crédits Netlify : regroupez vos modifications avant de cliquer.")) return;
    bouton.disabled = true;
    try {
      var r = await fetch("/.netlify/functions/mettre-en-ligne", {
        method: "POST",
        headers: { authorization: "Bearer " + (await user.jwt()) },
      });
      alert(r.ok ? "C’est parti : le site sera à jour dans 2 à 3 minutes." : "La mise en ligne a échoué (erreur " + r.status + "). Réessayez dans un moment.");
    } catch (e) {
      alert("La mise en ligne a échoué : " + e.message);
    }
    bouton.disabled = false;
  });
})();
