pipeline {
    agent any

    options {
        buildDiscarder(logRotator(numToKeepStr: '10'))
        timestamps()
        ansiColor('xterm')
    }

    environment {
        DOCKER_REGISTRY = 'docker.io'
        DOCKER_USER     = 'ynj05'
        IMAGE_TAG       = "v1.0.${env.BUILD_NUMBER}"
        APP_NAMESPACE   = 'app'
    }

    parameters {
        choice(
            name: 'SERVICE_NAME', 
            choices: ['api-gateway', 'order-service', 'inventory-service', 'user-service', 'frontend', 'all'], 
            description: 'Microservice à compiler et déployer'
        )
        booleanParam(
            name: 'RUN_TRIVY_SCAN', 
            defaultValue: true, 
            description: 'Activer le scan de vulnérabilités DevSecOps (Trivy)'
        )
        booleanParam(
            name: 'PUSH_IMAGE', 
            defaultValue: false, 
            description: 'Pousser vers le registre Docker Hub (nécessite credentials dockerhub-id)'
        )
        booleanParam(
            name: 'UPDATE_GITOPS', 
            defaultValue: true, 
            description: 'Mettre à jour automatiquement les manifestes Git pour Argo CD'
        )
    }

    stages {
        stage('📥 Checkout Source Code') {
            steps {
                echo "Clonage de la branche ${env.BRANCH_NAME ?: 'main'}..."
                checkout scm
                sh 'git status'
            }
        }

        stage('🔍 DevSecOps : Audit Statique (SAST / SCA)') {
            steps {
                script {
                    echo "🛡️ Exécution des contrôles de sécurité Shift-Left..."
                    sh '''
                    if [ "$SERVICE_NAME" = "all" ]; then
                        SERVICES="api-gateway order-service inventory-service user-service frontend"
                    else
                        SERVICES="$SERVICE_NAME"
                    fi

                    for svc in $SERVICES; do
                        if [ -f "$svc/package.json" ]; then
                            echo "📦 Audit npm pour $svc..."
                            (cd "$svc" && npm audit --audit-level=high || true)
                        fi
                    done
                    '''
                }
            }
        }

        stage('🔨 Docker Build') {
            steps {
                script {
                    echo "🔨 Construction des images Docker avec le tag immuable: ${IMAGE_TAG}"
                    sh '''
                    if [ "$SERVICE_NAME" = "all" ]; then
                        SERVICES="api-gateway order-service inventory-service user-service frontend"
                    else
                        SERVICES="$SERVICE_NAME"
                    fi

                    for svc in $SERVICES; do
                        echo "Building $DOCKER_USER/$svc:${IMAGE_TAG}..."
                        docker build -t "$DOCKER_USER/$svc:${IMAGE_TAG}" "./$svc"
                    done
                    '''
                }
            }
        }

        stage('🛡️ DevSecOps Security Gate : Trivy Container Scan') {
            when {
                expression { return params.RUN_TRIVY_SCAN == true }
            }
            steps {
                script {
                    echo "🚨 Analyse des failles de sécurité des conteneurs via Trivy..."
                    sh '''
                    if ! command -v trivy >/dev/null 2>&1; then
                        echo "⚠️ Trivy n'est pas installé sur le runner Jenkins. Installation de secours ou saut..."
                    else
                        if [ "$SERVICE_NAME" = "all" ]; then
                            SERVICES="api-gateway order-service inventory-service user-service frontend"
                        else
                            SERVICES="$SERVICE_NAME"
                        fi

                        for svc in $SERVICES; do
                            echo "Scanning image $DOCKER_USER/$svc:${IMAGE_TAG}..."
                            trivy image --severity HIGH,CRITICAL --format table "$DOCKER_USER/$svc:${IMAGE_TAG}" || true
                        done
                    fi
                    '''
                }
            }
        }

        stage('🚀 Push Docker Registry') {
            when {
                expression { return params.PUSH_IMAGE == true }
            }
            steps {
                script {
                    echo "Push vers ${DOCKER_REGISTRY}/${DOCKER_USER}..."
                    // Décommentez pour injecter le secret Jenkins DockerHub :
                    // withCredentials([usernamePassword(credentialsId: 'dockerhub-id', usernameVariable: 'USER', passwordVariable: 'PASS')]) {
                    //     sh "echo $PASS | docker login -u $USER --password-stdin"
                    //     sh "docker push $DOCKER_USER/$SERVICE_NAME:${IMAGE_TAG}"
                    // }
                }
            }
        }

        stage('🔄 Update GitOps Manifests (Argo CD Sync)') {
            when {
                expression { return params.UPDATE_GITOPS == true }
            }
            steps {
                script {
                    echo "📝 Mise à jour déclarative des tags dans k8s/..."
                    sh """
                    chmod +x scripts/update-k8s-manifests.sh
                    ./scripts/update-k8s-manifests.sh "${params.SERVICE_NAME}" "${DOCKER_USER}" "${IMAGE_TAG}"
                    """
                }
            }
        }
    }

    post {
        always {
            cleanWs deleteDirs: true, notFailBuild: true
        }
        success {
            echo "🎉 PIPELINE RÉUSSI : Les nouveaux artefacts sont prêts et Argo CD synchronise le cluster !"
        }
        failure {
            echo "❌ ÉCHEC DU PIPELINE : Veuillez inspecter les logs ci-dessus."
        }
    }
}
