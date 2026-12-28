/** Isolated LocalSync storage facade; never reads or writes account/legacy keys. */
export const PRACTICE_FIELD_PREFIX='landnam-practice-mining-v2:'
export function isolatedPracticeStorage(prefix='landnam-solar-mining-fixture-v2:'):Storage{
  return {
    get length(){return 0},clear(){},key(){return null},
    getItem(key){return localStorage.getItem(prefix+key)},
    setItem(key,value){localStorage.setItem(prefix+key,value)},
    removeItem(key){localStorage.removeItem(prefix+key)}
  }
}
