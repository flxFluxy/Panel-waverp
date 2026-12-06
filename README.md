# Wave | WL — Panel Staff

Base de projet full-stack pour reproduire le panel montré dans les captures.

## Inclus dans cette première version
- Interface sombre responsive avec navigation latérale.
- Connexion Discord OAuth2.
- Vérification de l'appartenance au serveur via le bot Discord.
- Récupération des membres et des rôles Discord.
- Synchronisation initiale des membres vers la base locale.
- Gestion de tableaux avec catégories et cartes illimitées côté application.
- Association des rôles Discord aux fonctions, pôles et permissions.
- Comptes rendus avec modèle personnalisable par un administrateur.
- Stockage SQLite, journal d'audit.
- Pages de base pour agenda, notes, suggestions, formulaires, suivi et RH.

## Installation
1. Installer Node.js 20 ou supérieur.
2. Copier `.env.example` vers `.env`.
3. Renseigner les identifiants de l'application Discord et du bot.
4. Dans le portail développeur Discord, ajouter l'URL de redirection exacte :
   `http://localhost:3000/auth/discord/callback`
5. Inviter le bot sur le serveur avec les permissions nécessaires pour lire les membres et rôles.
6. Installer et démarrer :
   ```bash
   npm install
   npm start
   ```
7. Ouvrir `http://localhost:3000`.

## Variables Discord
- `DISCORD_CLIENT_ID` et `DISCORD_CLIENT_SECRET` : application OAuth2.
- `DISCORD_REDIRECT_URI` : URL callback exacte.
- `DISCORD_BOT_TOKEN` : token du bot, conservé uniquement côté serveur.
- `DISCORD_GUILD_ID` : identifiant du serveur.
- `ADMIN_DISCORD_IDS` : IDs des administrateurs du panel, séparés par des virgules.
- `STAFF_ROLE_IDS` : IDs des rôles autorisés à se connecter. Vide = tout membre du serveur peut se connecter (à éviter en production).

## Permissions Discord
Les associations de rôles sont administrées uniquement par les comptes listés dans `ADMIN_DISCORD_IDS`.
Pour chaque association, renseigne les permissions nécessaires, par exemple :
- `staff.read`, `staff.write`, `staff.delete`
- `boards.read`, `boards.write`, `boards.delete`
- `reports.read`, `reports.write`, `reports.delete`
- `agenda.read`, `agenda.write`, `notes.read`, `notes.write`
- `suggestions.read`, `suggestions.write`
- `forms.read`, `forms.write`
- `followup.read`, `followup.write`, `hr.read`, `hr.write`

Les administrateurs du panel définis dans `ADMIN_DISCORD_IDS` contournent ces vérifications. Les rôles Discord sont lus depuis la session de connexion ; une reconnexion est nécessaire après un changement de rôles.

## Personnalisation des comptes rendus
Un administrateur peut ouvrir Comptes rendus > Personnaliser le formulaire. Le modèle est structuré en sections et champs. Le JSON permet de créer autant de sections et de champs que nécessaire. Types de champs pris en charge dans cette version : `text`, `textarea`, `number`.

## À compléter avant mise en production
Cette version est un socle fonctionnel, pas encore un déploiement public sécurisé complet. Avant ouverture aux équipes :
- remplacer le stockage de session mémoire par Redis ou une base persistante ;
- compléter la matrice de permissions pour chaque module et chaque action. Le serveur vérifie déjà les permissions `nom-du-module.read`, `nom-du-module.write` et `nom-du-module.delete` à partir des associations de rôles Discord ;
- ajouter pagination et synchronisation incrémentale Discord ;
- ajouter protections CSRF, limitation de débit, sauvegardes et validation stricte des données ;
- compléter les workflows métier de calendrier, absences, sanctions, évaluations, commentaires et notifications ;
- déployer en HTTPS et renseigner l'URL publique dans Discord OAuth2.
Ne jamais mettre le token du bot ou le secret OAuth dans le code frontend.


## Utilisation sur téléphone
L'interface dispose d'un menu latéral ouvrable avec le bouton « Menu », de cartes adaptées aux petits écrans, de tableaux défilants horizontalement et de fenêtres de formulaire adaptées au tactile. Ouvre simplement l'URL du panel depuis le navigateur de ton téléphone.

## Où se trouve `staff.read` ?
`staff.read` n'est pas un fichier : c'est une clé de permission.
- Vérification côté serveur : `server.js`, dans la fonction `requirePermission` et la route de lecture des enregistrements (autour des lignes 148-149).
- Liste des permissions et explication : `README.md`, section « Permissions Discord ».
- Attribution : dans le panel, rubrique « Rôles & pôles », associe un rôle Discord à la permission `staff.read`.


## Préconfiguration des permissions de lecture Wave WL
Le formulaire « Rôles & pôles » préremplit maintenant ces permissions :
`staff.read`, `org.read`, `roles.read`, `agenda.read`, `boards.read`, `notes.read`, `suggestions.read`, `forms.read`, `followup.read`, `reports.read`.

Pour activer réellement ces droits pour ton équipe :
1. Connecte-toi avec un compte administrateur du panel.
2. Ouvre « Rôles & pôles » puis « Ajouter une association ».
3. Sélectionne le rôle Discord qui doit recevoir ces droits.
4. Laisse les 10 permissions préremplies, puis enregistre.

Le rôle Discord cible ne peut pas être deviné automatiquement : il doit être sélectionné dans la liste de ton serveur. Les permissions sont enregistrées dans la base SQLite `wave-wl.sqlite` au moment où tu valides l'association.


## Apparence et thème
Le panel comprend désormais un bouton « Thème clair / Thème sombre » dans le bas du menu latéral. Le choix est conservé dans le navigateur. Des effets lumineux bleus/cyans, des halos d'arrière-plan, des états de survol et des focus visibles ont également été ajoutés.


## Suivi du staff
La rubrique « Suivi du staff » comprend les onglets Absences, Sanctions et Évaluations. Les éléments sont stockés dans les enregistrements `followup` de la base SQLite.
- Pour consulter : permission `followup.read`.
- Pour créer, modifier et valider : permission `followup.write`.
- Pour supprimer : permission `followup.delete`.
Les notifications Discord automatiques et le changement automatique du statut Actif/Inactif selon les dates d'absence nécessitent une intégration serveur dédiée ; l'interface enregistre les demandes et décisions, mais ne prétend pas envoyer ces notifications ni exécuter un planificateur.


## Correctif stabilité — Suivi du staff
La page Suivi du staff charge maintenant les données avec gestion d'erreur visible, état de chargement et bouton « Réessayer ». Les erreurs API ne laissent plus la page dans un état vide. Le calendrier des absences utilise une grille explicite (sans CSS subgrid) et un défilement horizontal, pour éviter les problèmes de rendu sur certains navigateurs et écrans.


## Ajustements visuels et fonctionnels — 29/11/2026
- Calendrier des absences : les numéros des jours sont affichés uniquement sur l'en-tête, pas sur chaque ligne membre.
- Sanctions : filtres compacts, alignés et cohérents avec le thème sombre/clair.
- Critères et rythme : fenêtre de configuration dédiée, choix du pôle, ajout/suppression des critères et sauvegarde côté serveur.
- Menus déroulants : couleurs harmonisées avec les panneaux, y compris les options natives.
- Comptes rendus : navigation segmentée Suivi / Historique / Nouveau compte rendu / Mes comptes rendus.


## Synchronisation Discord limitée au serveur Wave WL
La synchronisation, la récupération des rôles et la vérification d'appartenance lors de la connexion sont verrouillées sur le serveur Discord `1541456102699302946`. Le bot peut être présent sur d'autres serveurs : aucun membre ni rôle de ces autres serveurs ne sera récupéré par ces routes. La valeur `DISCORD_GUILD_ID` du `.env.example` est également renseignée pour faciliter le déploiement.


## Retirer du panel les membres du serveur Discord à exclure
Dans la rubrique Staff, un bouton administrateur « Retirer les membres de l'ancien Discord » interroge le serveur `1350435537000861819` puis supprime de la liste Staff les fiches correspondant à ses membres actuels. Cela ne bannit personne de Discord et ne supprime pas les comptes Discord. Le bot doit être présent dans ce serveur et disposer de l'intent Server Members. Les évaluations, sanctions et comptes rendus historiques ne sont pas supprimés.


## Nettoyage des membres par rôles Discord
Dans Staff, le bouton administrateur « Retirer les membres des rôles exclus » compare les rôles Discord des membres du serveur Wave WL `1541456102699302946` avec les six IDs configurés :
- `1575574298691641517`
- `1548762387463671870`
- `1562872231913328664`
- `1576674175039316141`
- `1570917081824895068`
- `1541531407623397451`
Les fiches Staff des membres qui possèdent au moins un de ces rôles sont supprimées de la table `staff`. Aucun rôle Discord n'est retiré et aucun compte Discord n'est banni. Les sanctions, évaluations et comptes rendus historiques restent intacts.


## Notifications agenda et sanctions d'absence

- Les annonces de réunion et d'événement déclenchent un message privé Discord aux membres ciblés.
- Un rappel automatique est envoyé environ 15 minutes avant le début (le serveur doit rester démarré).
- Pour activer le remplacement temporaire des rôles lors d'une sanction de type « Absence », renseigner `ABSENCE_ROLE_ID` dans `.env`. Le bot doit disposer de la permission **Gérer les rôles**, et son rôle doit être placé au-dessus du rôle d'absence.
- Le retrait de la sanction d'absence restaure les rôles enregistrés avant son application.
- Les messages privés restent soumis aux paramètres de confidentialité Discord des destinataires.

## Publication d'Embeds

La rubrique « Embed » permet aux administrateurs de publier un embed dans un salon textuel du serveur Wave WL. Le bot doit avoir les permissions **Voir le salon** et **Envoyer des messages** (et, selon les paramètres du salon, **Intégrer des liens**).


## Notifications Discord et sanctions d'absence

Le bot doit être présent sur le serveur Wave WL (`1541456102699302946`) avec :
- l'intent privilégié **Server Members Intent** activé dans le Discord Developer Portal ;
- la permission **Voir les salons**, **Envoyer des messages** et **Intégrer des liens** pour publier les embeds ;
- la permission **Gérer les rôles**, avec son rôle placé au-dessus des rôles staff concernés, pour appliquer puis retirer une sanction de type Absence ;
- l'accès aux messages privés des membres (les paramètres de confidentialité des membres peuvent toutefois bloquer les MP).

Les annonces de réunion/événement sont envoyées aux membres du staff sélectionnés (tout le staff, pôles, rôles ou invités). Un rappel est ensuite envoyé environ 15 minutes avant le début, si le serveur Node.js est en fonctionnement.

Les comptes rendus s'ouvrent en cliquant sur leur carte. Les administrateurs peuvent consulter les validations du règlement depuis l'onglet Règlement.

La sanction de type Absence retire les rôles staff configurés dans `STAFF_ROLE_IDS` et les associations de rôles qui donnent `staff.read`. La suppression de la sanction restaure les rôles précédemment retirés, sauf si une autre sanction d'absence est encore active pour le même membre.


## Mise à jour – présence Discord et sanctions d'absence

Après remplacement des fichiers, exécuter `npm install` puis `npm start` afin d'installer la dépendance WebSocket utilisée pour lire les présences Discord.

Dans le portail développeur Discord, activer les intents privilégiés **Server Members Intent** et **Presence Intent** pour le bot. Le bot doit être membre du serveur Wave WL. Sans Presence Intent, la carte « Staff en ligne » affiche `—`.

Le rôle d'absence configuré est `1577476565690753106`. Le bot doit avoir la permission **Gérer les rôles** et son rôle le plus haut doit être supérieur à tous les rôles staff et au rôle d'absence. Une sanction de type Absence remplace les rôles attribués du membre par le seul rôle d'absence ; le retrait de cette sanction restaure les rôles mémorisés.


## Synchronisation automatique Discord

Le panel synchronise automatiquement les membres et leurs rôles du serveur Wave WL (`1541456102699302946`) au démarrage puis toutes les 60 secondes. Le serveur doit rester démarré et `DISCORD_BOT_TOKEN` doit être configuré. Les informations personnalisées des fiches (fonction, statut, etc.) sont conservées.


## Nouveautés — organisation et communication du staff

- Depuis la liste Staff, l'enveloppe permet d'envoyer un message privé personnalisé à un membre ; le bouton « Message personnalisé » permet de contacter plusieurs membres cochés. L'envoi utilise le bot Discord et respecte les paramètres de confidentialité des destinataires.
- Les cartes To do list disposent d'une priorité : urgente (rouge), moyenne (orange) ou basse (jaune).
- Les nouveaux membres sont signalés pendant leurs quatre premiers jours dans le panel.
- La rubrique « Gestion » (administrateurs du panel uniquement) permet de définir les rôles Discord autorisés par catégorie. Une fois une matrice enregistrée, les accès API de la catégorie sont contrôlés par cette matrice ; les administrateurs du panel conservent l'accès.
- La rubrique « Documentation » permet de publier des guides, du texte, des images importées, des liens externes et de choisir une visibilité par rôle, pôle ou membre. L'onglet « Commandes » récupère les commandes d'application enregistrées sur le serveur Discord via l'API Discord.
- Le tableau de bord personnel affiche l'activité du compte connecté sur les 14 derniers jours.
- La rubrique « Logs » présente jusqu'à 1 000 actions avec recherche et filtres de période.

### Prérequis des nouvelles fonctions

Le bot doit rester démarré et disposer des permissions Discord nécessaires pour ouvrir des MP. Pour l'onglet Commandes, `DISCORD_CLIENT_ID` et `DISCORD_BOT_TOKEN` doivent être configurés ; l'API Discord doit pouvoir lire les commandes de l'application sur le serveur Wave WL. Les accès de catégorie sont gérés depuis « Gestion » et doivent être configurés par un administrateur du panel.
