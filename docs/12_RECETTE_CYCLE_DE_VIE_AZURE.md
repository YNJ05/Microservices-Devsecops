# 12 — Recette, coûts et cycle de vie Azure

## Recette de bout en bout

Exécute les contrôles sur le seul environnement `dev` avec des données synthétiques. Relève le commit source et l’heure UTC au début.

| Contrôle | Critère de réussite | Preuve |
| --- | --- | --- |
| Terraform | Plan revu, apply réussi, nouveau plan sans dérive inattendue, state privé | Révision IaC et résumé de plan |
| Accès Azure | Bastion → VM d’administration → API AKS, endpoints privés résolus, accès AKS via Entra | Sorties DNS et RBAC expurgées |
| Jenkins | Code approuvé, recette HTTP 201, scans bloquants et cinq images ACR au digest | URL du build et artefact de publication |
| GitOps | PR GitOps revue et fusionnée, Argo CD `Synced/Healthy`, Pods sur le digest attendu | Diff de PR, SHA Argo CD et `imageID` |
| Fonctionnel | Via le frontend privé, les trois backends répondent et la commande réduit le stock | Résultat du test [HTTP 201 et delta de stock](01_ARCHITECTURE_ET_DOCKER_COMPOSE.md#rejouer-la-recette-métier) |
| Sécurité | Sans identité autorisée, accès ACR et administration refusés. Un Pod de test conforme mais hors des sélecteurs autorisés ne peut pas joindre les backends | Résultat négatif attendu et contrôle positif depuis les sources autorisées |
| Signaux et alerte | Quatre cibles de métriques, logs de la requête, trace Gateway → commandes → stock et une alerte reçue puis résolue | Dashboard, ID de trace, notification |
| Rollback | Revert d’une promotion GitOps, Argo CD sur le nouveau commit de revert, ancien digest prêt et recette à nouveau verte | PR du revert, délai mesuré et sortie du test |

En cas d’échec, vérifie successivement le DNS privé, les rôles Azure et leur propagation, les événements Kubernetes, le commit réellement suivi par Argo CD et les sorties Jenkins. Rejoue la plus petite étape défaillante, puis la recette complète. Les digests nécessaires au rollback doivent rester dans ACR. Les données de démo en mémoire peuvent changer après un rollout ou un rollback.

## Coût et preuves

Calcule une estimation selon la région et le temps d’activité. Après un cycle, relève les coûts Azure par groupe de ressources et par catégorie, y compris les composants qui restent facturés lors de l’arrêt. Vérifie le budget et les notifications. Une alerte de budget informe les destinataires et ne coupe pas les ressources. [Calculateur Azure](https://azure.microsoft.com/en-us/pricing/calculator/) · [Budgets Azure](https://learn.microsoft.com/en-us/azure/cost-management-billing/costs/tutorial-acm-create-budgets)

Conserve le coût de la période, le nombre de requêtes, la latence p95, le délai de livraison et la durée du rollback avec leur méthode de mesure. Expurge les secrets, les identifiants personnels et les versions sensibles des captures. Utilise les résultats réellement obtenus pour présenter le projet.

## Arrêter ou retirer le lab

Pour une pause, arrête le polling Jenkins, attends la fin des builds, puis arrête AKS si la configuration le permet et désalloue les VM inutilisées. Vérifie les dépendances et les droits pour le redémarrage. ACR, les disques, Blob, Bastion, NAT et les autres ressources encore présentes peuvent continuer à être facturés. [Arrêt et démarrage AKS](https://learn.microsoft.com/en-us/azure/aks/start-stop-cluster)

Pour un retrait complet du lab dédié, suis cet ordre après validation du périmètre du plan de destruction.

1. Bloque les promotions, conserve le code et les preuves utiles, puis sauvegarde les données et artefacts à garder.
2. Depuis la VM d’administration, conserve une sauvegarde protégée du state et lance `terraform -chdir=infra/envs/dev plan -destroy -out=dev-destroy.tfplan`. Relis le plan puis applique-le depuis la même VM. Le stockage du state, Bastion et la VM d’administration appartiennent au bootstrap et doivent rester disponibles pendant l’opération.
3. Vérifie la disparition des ressources de plateforme et les éléments à facturation résiduelle. Key Vault avec purge protection reste soumis au délai de rétention. Les artefacts GitHub, sauvegardes et copies de preuve ont leur propre cycle de conservation.
4. Depuis le poste avec le state du bootstrap, prépare et relis `terraform -chdir=infra/bootstrap plan -destroy -out=bootstrap-destroy.tfplan`. Confirme le sort du state distant avant d’appliquer. Surveille la fermeture des tunnels et vérifie dans Azure que les composants facturants du lab ont bien été retirés.

[Retour au sommaire](README.md)
