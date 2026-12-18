import { describe, expect, it } from 'vitest';

import { parseLines } from './mrz';
import { MrzReader, restoreFillers } from './mrz-reader';

// ICAO 9303 specimens ("Utopia"), not real people.
const TD1 = ['I<UTOD231458907<<<<<<<<<<<<<<<', '7408122F1204159UTO<<<<<<<<<<<6', 'ERIKSSON<<ANNA<MARIA<<<<<<<<<<'];
const TD3 = ['P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<', 'L898902C36UTO7408122F1204159ZE184226B<<<<<10'];

describe('parseLines', () => {
  it('reads every field of an ID card', () => {
    const r = parseLines('TD1', TD1);
    expect(r).toMatchObject({
      valid: true,
      documentNumber: 'D23145890',
      surname: 'ERIKSSON',
      givenNames: 'ANNA MARIA',
      birthDate: '1974-08-12',
      sex: 'F',
    });
  });

  it('rejects a birth date whose check digit is wrong', () => {
    const r = parseLines('TD1', [TD1[0], '7408132F1204159UTO<<<<<<<<<<<6', TD1[2]]);
    expect(r.checks.birthDate).toBe(false);
    expect(r.valid).toBe(false);
  });
});

describe('MrzReader', () => {
  it('accepts a card only once a second frame confirms the names', () => {
    const r = new MrzReader();
    expect(r.push(['REPUBLIQUE', ...TD1])).toBeNull();
    expect(r.state).toBe('confirming');
    expect(r.push(TD1)?.documentNumber).toBe('D23145890');
  });

  it('does not accept names that were read differently in each frame', () => {
    const r = new MrzReader();
    expect(r.push([TD1[0], TD1[1], 'ERIKSSON<<ANNA<MARlA<<<<<<<<<<'])).toBeNull();
    expect(r.push([TD1[0], TD1[1], 'ERIKSS0N<<ANNA<MARIA<<<<<<<<<<'])).toBeNull();
    r.push(TD1);
    expect(r.push(TD1)?.givenNames).toBe('ANNA MARIA');
  });

  it('reads passports', () => {
    const r = new MrzReader();
    r.push(TD3);
    expect(r.push(TD3)?.documentNumber).toBe('L898902C3');
  });

  it('pools lines from frames that each missed one line', () => {
    const r = new MrzReader();
    expect(r.push([TD1[0], TD1[1]])).toBeNull();
    const got = r.push([TD1[1], TD1[2]]) ?? r.push([TD1[0], TD1[2]]);
    expect(got?.documentNumber).toBe('D23145890');
  });

  it('reads a driving licence, even from frames that each missed a line', () => {
    const DL = ['DLUTOD231458907<<<<<<<<<<<<<<<', TD1[1], TD1[2]];
    const r = new MrzReader();
    expect(r.push([DL[0], DL[1]])).toBeNull();
    const got = r.push([DL[1], DL[2]]) ?? r.push([DL[0], DL[2]]);
    expect(got).toMatchObject({ documentCode: 'DL', documentNumber: 'D23145890' });
  });

  it('reads a card whose filler runs came back short', () => {
    const short = ['I<UTOD231458907<<<<', '7408122F1204159UTO<<<6', 'ERIKSSON<<ANNA<MARIA<<'];
    const r = new MrzReader();
    r.push(short);
    expect(r.push(short)).toMatchObject({ documentNumber: 'D23145890', givenNames: 'ANNA MARIA' });
  });

  it('never completes a name that may be cut off', () => {
    const cut = ['ERIKSSON<<ANNA<MAR', 'ERIKSSON<<ANNA<', 'ERIKSSON<<'];
    expect(restoreFillers(cut)).toEqual(cut);
  });

  it('keeps searching on ordinary card text', () => {
    const r = new MrzReader();
    expect(r.push(['REPUBLIQUE ALGERIENNE DEMOCRATIQUE ET POPULAIRE', "CARTE NATIONALE D'IDENTITE"])).toBeNull();
    expect(r.state).toBe('searching');
  });
});
