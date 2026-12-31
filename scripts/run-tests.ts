import { runReferenceCasesVerification } from '../src/math/referenceCases';
import {
  runAsyncExecutionTests,
  runTechnicalTestSuite,
  runUnitAndPropertyTests,
} from '../src/math/technicalTests';

interface FailureRecord {
  id: string;
  title: string;
  observed: string;
}

async function main(): Promise<void> {
  const startedAt = Date.now();

  const refs = runReferenceCasesVerification();
  const units = runUnitAndPropertyTests();
  const techs = runTechnicalTestSuite();
  const asyncs = await runAsyncExecutionTests();

  const refPassed = refs.filter((r) => r.matchesReference).length;
  const unitPassed = units.filter((r) => r.passed).length;
  const techPassed = techs.filter((r) => r.passed).length;
  const asyncPassed = asyncs.filter((r) => r.passed).length;

  const totalPassed = refPassed + unitPassed + techPassed + asyncPassed;
  const totalCount = refs.length + units.length + techs.length + asyncs.length;
  const elapsedMs = Date.now() - startedAt;

  const failures: FailureRecord[] = [
    ...refs
      .filter((r) => !r.matchesReference)
      .map((r) => ({
        id: `REF-${r.caseNumber}`,
        title: r.title,
        observed: `esperado=${r.expectedReference} | obtido=${r.computedByEngine}`,
      })),
    ...[...units, ...techs, ...asyncs]
      .filter((r) => !r.passed)
      .map((r) => ({
        id: r.id,
        title: r.title,
        observed: r.observedOutput,
      })),
  ];

  console.log('=== Suite Automatizada — Gerador de Questões Matemáticas ===');
  console.log(`Casos de referência : ${refPassed}/${refs.length}`);
  console.log(`Unitários & propr.  : ${unitPassed}/${units.length}`);
  console.log(`Técnicos & mutação  : ${techPassed}/${techs.length}`);
  console.log(`Execução assíncrona : ${asyncPassed}/${asyncs.length}`);
  console.log(`Total               : ${totalPassed}/${totalCount} (${elapsedMs} ms)`);

  if (failures.length > 0) {
    console.error('\nFalhas detectadas:');
    for (const f of failures) {
      console.error(`  - [${f.id}] ${f.title}: ${f.observed}`);
    }
    process.exitCode = 1;
    return;
  }

  console.log('Status              : TODOS OS TESTES APROVADOS');
}

main().catch((err) => {
  console.error('Erro inesperado ao executar a suite de testes:', err);
  process.exitCode = 1;
});
