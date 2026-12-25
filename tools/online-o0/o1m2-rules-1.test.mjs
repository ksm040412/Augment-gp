// M2-1: 온라인 8대의 카드·진화·시너지가 싱글과 같은 조건·효과인지 (o1m2-same.mjs 설명). 오래 걸려 네 파일로 나눠 동시에 돌린다.
import {test} from 'node:test';
import {checkBuilds} from './o1m2-same.mjs';
checkBuilds(0,4,test);
