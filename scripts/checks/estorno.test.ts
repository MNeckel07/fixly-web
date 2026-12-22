import { test } from "node:test";
import assert from "node:assert/strict";
import { contaDoEstorno, lerValorBR } from "../../src/lib/estorno.ts";

const base = { amount: 100, provider_net: 85, advance_amount: 0, advance_released_at: null };

test("integral devolve tudo e o profissional fica com zero", () => {
  const c = contaDoEstorno(base, 100);
  assert.deepEqual([c.integral, c.estorno, c.retido, c.liquidoProfissional], [true, 100, 0, 0]);
});
test("parcial abate na mesma proporção", () => {
  const c = contaDoEstorno(base, 40);
  assert.deepEqual([c.integral, c.estorno, c.retido, c.liquidoProfissional], [false, 40, 60, 51]);
});
test("zero = tudo do profissional", () => {
  const c = contaDoEstorno(base, 0);
  assert.deepEqual([c.integral, c.estorno, c.liquidoProfissional], [false, 0, 85]);
});
test("adiantamento liberado sai do máximo", () => {
  const p = { amount: 100, provider_net: 84.5, advance_amount: 50, advance_released_at: "2026-12-01T00:00:00Z" };
  const c = contaDoEstorno(p, 999);
  assert.deepEqual([c.maximo, c.estorno, c.integral, c.adiantado], [50, 50, true, 50]);
  assert.equal(contaDoEstorno({ ...p, advance_released_at: null }, 999).maximo, 100);
});
test("nunca passa do cobrado nem fica negativo", () => {
  assert.equal(contaDoEstorno(base, 500).estorno, 100);
  assert.equal(contaDoEstorno(base, -5).estorno, 0);
});
test("valor digitado em pt-BR", () => {
  assert.deepEqual(["1.234,56", "1234,5", "R$ 40", "12.50", "1.234", "", "abc", "1,234"].map(lerValorBR),
    [1234.56, 1234.5, 40, 12.5, 1234, null, null, null]);
});
