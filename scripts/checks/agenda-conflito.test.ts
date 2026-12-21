// node --experimental-strip-types --test scripts/checks/agenda-conflito.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { choqueCom, intervaloDe, ladoALado, sobrepoe } from "../../src/lib/agendaConflito.ts";

const iv = (hm: string, dur: number) => intervaloDe(`2026-12-06T${hm}:00-03:00`, dur);

test("mesmo horário e sobreposição parcial são conflito; encostar não é", () => {
  assert.equal(sobrepoe(iv("08:00", 120), iv("08:00", 120)), true);
  assert.equal(sobrepoe(iv("08:00", 120), iv("09:30", 60)), true);
  assert.equal(sobrepoe(iv("08:00", 240), iv("09:00", 60)), true); // um dentro do outro
  assert.equal(sobrepoe(iv("08:00", 120), iv("10:00", 60)), false);
  assert.equal(choqueCom(iv("10:00", 60), [iv("08:00", 120), iv("11:00", 60)]), undefined);
});

test("o caso do PDF (06/12, 8h, três serviços) fica em três colunas", () => {
  const f = ladoALado([iv("08:00", 120), iv("08:00", 120), iv("08:00", 240)]);
  assert.deepEqual(new Set(f.map((x) => x.coluna)), new Set([0, 1, 2]));
  assert.ok(f.every((x) => x.colunas === 3));
});

test("quem não cruza com ninguém fica com a largura inteira", () => {
  const f = ladoALado([iv("08:00", 60), iv("08:30", 60), iv("14:00", 60)]);
  assert.deepEqual(f, [{ coluna: 0, colunas: 2 }, { coluna: 1, colunas: 2 }, { coluna: 0, colunas: 1 }]);
});

test("coluna liberada é reaproveitada dentro do mesmo grupo", () => {
  const f = ladoALado([iv("08:00", 240), iv("08:00", 60), iv("10:00", 60)]);
  assert.deepEqual(f.map((x) => x.coluna), [0, 1, 1]);
  assert.ok(f.every((x) => x.colunas === 2));
});

test("serviço de 15 min ocupa meia hora no desenho", () => {
  const f = ladoALado([iv("08:00", 15), iv("08:15", 60)]);
  assert.ok(f.every((x) => x.colunas === 2));
  assert.deepEqual(ladoALado([]), []);
});
