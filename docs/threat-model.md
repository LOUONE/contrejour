# Modèle de menace

> TODO
> Remplace chaque question par ta réponse, puis supprime les questions et les indices.
> Test : quelqu'un qui n'a jamais vu le projet doit pouvoir te contredire sur un point précis.

## 1. Ce qu'on protège

- Qu'est-ce qui serait grave si ça sortait de l'appareil ? Le texte de l'email, mais quoi d'autre ?
- Est-ce que le simple fait qu'une personne analyse un email est déjà une information ?

*Indice : pense aux adresses, aux liens uniques par destinataire, aux noms de pièces jointes.*

## 2. Contre qui

Pour chacun : ce qu'il veut, et ce qu'il contrôle déjà.

- L'auteur de l'email. Il a écrit chaque octet du fichier que tu ouvres.
- Nous, Contrejour. Que pourrait faire une version de l'app modifiée demain matin ?
- L'hébergeur, et quelqu'un sur le réseau.
- Une extension du navigateur.

*Indice : le plus gênant n'est pas forcément le plus loin.*

## 3. Ce qui nous protège, et comment on le sait

Une ligne par protection : la règle, l'attaque qu'elle bloque, le test qui le prouve.

- La CSP avec `connect-src 'none'`
- Le noyau Rust en WebAssembly
- Aucun HTML d'email dans la page
- Le worker tué après 5 secondes

*Indice : si tu ne trouves pas le test, ce n'est pas une protection, c'est une intention.*

## 4. Ce qu'on ne protège pas

- Qu'est-ce que la CSP laisse passer ? Regarde le rapport du test réseau avant de répondre.
- À qui l'utilisateur fait-il confiance le jour où il ouvre la page ?
- Qu'est-ce qui change le jour où on ajoute un service worker pour le mode hors ligne ?

*Indice : cette partie est celle qu'un ingénieur sécurité lira en premier.*

## 5. La promesse

En une phrase, ce que tu peux dire à ta mère sans mentir. Puis une phrase que tu n'as pas le droit de dire.
