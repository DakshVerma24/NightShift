import sonarqubeScanner from 'sonarqube-scanner';
import 'dotenv/config';

export function runSonarQubeCheck(callback) {
  sonarqubeScanner({
    serverUrl: process.env.SONAR_HOST_URL || 'https://sonarcloud.io',
    token: process.env.SONAR_TOKEN || '',
    options: {
      'sonar.projectKey': 'nightshift-omega',
      'sonar.organization': 'future-agi',
      'sonar.sources': '.',
      'sonar.exclusions': 'node_modules/**,runs/**,temp_repo/**'
    }
  }, () => {
    console.log('SonarQube quality gate analysis completed.');
    if (callback) callback();
  });
}
