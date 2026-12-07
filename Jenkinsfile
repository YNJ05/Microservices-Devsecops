pipeline {
    agent any

    options {
        buildDiscarder(logRotator(numToKeepStr: '10'))
        timestamps()
        ansiColor('xterm')
        skipDefaultCheckout(true)
        disableConcurrentBuilds()
        disableRestartFromStage()
    }

    environment {
        DOCKER_REGISTRY = 'docker.io'
        DOCKER_USER = 'ynj05'
    }

    parameters {
        choice(
            name: 'SERVICE_NAME',
            choices: ['api-gateway', 'order-service', 'inventory-service', 'user-service', 'frontend', 'all'],
            description: 'Composant à construire'
        )
        booleanParam(
            name: 'RUN_TRIVY_SCAN',
            defaultValue: true,
            description: 'Scanner les images avec Trivy. Requis pour publier.'
        )
        booleanParam(
            name: 'PUSH_IMAGE',
            defaultValue: false,
            description: 'Publier les images sur Docker Hub avec le credential dockerhub-id'
        )
        booleanParam(
            name: 'UPDATE_GITOPS',
            defaultValue: false,
            description: 'Publier une branche GitOps pour revue. Requiert PUSH_IMAGE.'
        )
    }

    stages {
        stage('Validate Parameters') {
            steps {
                script {
                    if (params.UPDATE_GITOPS && !params.PUSH_IMAGE) {
                        error('UPDATE_GITOPS requiert PUSH_IMAGE.')
                    }
                    if (params.PUSH_IMAGE && !params.RUN_TRIVY_SCAN) {
                        error('La publication requiert RUN_TRIVY_SCAN.')
                    }
                    if (params.PUSH_IMAGE && env.BRANCH_NAME != 'main') {
                        error('La publication est réservée au job Multibranch de main.')
                    }
                    def allServices = 'api-gateway order-service inventory-service user-service frontend'
                    env.SELECTED_SERVICES = params.SERVICE_NAME == 'all' ? allServices : params.SERVICE_NAME
                }
            }
        }

        stage('Checkout Source Code') {
            steps {
                checkout scm
                script {
                    env.SOURCE_COMMIT = sh(script: 'git rev-parse HEAD', returnStdout: true).trim()
                    env.IMAGE_TAG = "git-${env.SOURCE_COMMIT.take(12)}-${env.BUILD_NUMBER}"
                }
            }
        }

        stage('Audit npm Dependencies') {
            steps {
                sh '''
                    set -eu
                    for svc in $SELECTED_SERVICES; do
                        if [ "$svc" != frontend ]; then
                            npm --prefix "./services/$svc" audit --omit=dev --audit-level=high
                        fi
                    done
                '''
            }
        }

        stage('Docker Build') {
            steps {
                sh '''
                    set -eu
                    for svc in $SELECTED_SERVICES; do
                        docker build --tag "$DOCKER_REGISTRY/$DOCKER_USER/$svc:$IMAGE_TAG" "./services/$svc"
                    done
                '''
            }
        }

        stage('Trivy Security Gate') {
            when {
                expression { params.RUN_TRIVY_SCAN }
            }
            steps {
                sh '''
                    set -eu
                    if ! command -v trivy >/dev/null 2>&1; then
                        echo "Trivy doit être installé sur l'agent Jenkins." >&2
                        exit 1
                    fi
                    for svc in $SELECTED_SERVICES; do
                        trivy image --image-src docker --scanners vuln --severity HIGH,CRITICAL \
                            --exit-code 1 "$DOCKER_REGISTRY/$DOCKER_USER/$svc:$IMAGE_TAG"
                    done
                '''
            }
        }

        stage('Publish Docker Images') {
            when {
                expression { params.PUSH_IMAGE }
            }
            steps {
                withCredentials([usernamePassword(
                    credentialsId: 'dockerhub-id',
                    usernameVariable: 'REGISTRY_USER',
                    passwordVariable: 'REGISTRY_TOKEN'
                )]) {
                    sh '''
                        set -eu
                        set +x
                        DOCKER_CONFIG=$(mktemp -d)
                        export DOCKER_CONFIG
                        trap 'rm -rf -- "$DOCKER_CONFIG"' EXIT

                        printf '%s\\n' "$REGISTRY_TOKEN" | docker login "$DOCKER_REGISTRY" \
                            --username "$REGISTRY_USER" --password-stdin
                        : > "$DOCKER_CONFIG/published-images"

                        for svc in $SELECTED_SERVICES; do
                            repository="$DOCKER_REGISTRY/$DOCKER_USER/$svc"
                            if ! docker push "$repository:$IMAGE_TAG" > "$DOCKER_CONFIG/push.log" 2>&1; then
                                cat "$DOCKER_CONFIG/push.log" >&2
                                exit 1
                            fi
                            cat "$DOCKER_CONFIG/push.log"
                            digest=$(awk -v tag="$IMAGE_TAG:" \
                                '$1 == tag && $2 == "digest:" && $4 == "size:" { count++; digest = $3 }
                                 END { if (count == 1) print digest }' \
                                "$DOCKER_CONFIG/push.log")
                            if ! printf '%s\\n' "$digest" | grep -Ex 'sha256:[0-9a-f]{64}' >/dev/null; then
                                echo "Digest de publication introuvable pour $repository:$IMAGE_TAG." >&2
                                exit 1
                            fi
                            printf '%s %s@%s\\n' "$svc" "$repository" "$digest" >> "$DOCKER_CONFIG/published-images"
                        done
                        cp "$DOCKER_CONFIG/published-images" .gitops-images
                    '''
                }
            }
        }

        stage('Prepare GitOps Review') {
            when {
                expression { params.UPDATE_GITOPS }
            }
            steps {
                withCredentials([gitUsernamePassword(
                    credentialsId: 'gitops-github-id',
                    gitToolName: 'Default'
                )]) {
                    sh '''
                        set -eu
                        remote_main=$(git ls-remote --exit-code origin refs/heads/main)
                        if [ "$(printf '%s\\n' "$remote_main" | cut -f1)" != "$SOURCE_COMMIT" ]; then
                            echo "Relancer la promotion depuis le dernier commit de main." >&2
                            exit 1
                        fi

                        set --
                        while read -r service image; do
                            set -- "$@" "$service" "$image"
                        done < .gitops-images
                        ./scripts/update-k8s-manifests.sh "$@"

                        set --
                        for svc in $SELECTED_SERVICES; do
                            set -- "$@" "k8s/$svc-deployment.yaml"
                        done
                        if git diff --quiet HEAD -- "$@"; then
                            echo "Les digests publiés sont déjà dans Git."
                            exit 0
                        fi

                        branch="gitops/$IMAGE_TAG-$SERVICE_NAME"
                        git -c user.name='Jenkins CI Bot' -c user.email='ci-bot@jenkins.local' \
                            commit --only -m "ci(gitops): promote $SERVICE_NAME ($IMAGE_TAG)" -- "$@"
                        git push origin "HEAD:refs/heads/$branch"
                        echo "Ouvrir une pull request de $branch vers main pour déclencher la synchronisation après fusion."
                    '''
                }
            }
        }
    }

    post {
        always {
            cleanWs deleteDirs: true, notFailBuild: true
        }
    }
}
