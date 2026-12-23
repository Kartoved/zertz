import { describe, expect, it } from 'vitest';
import { evaluate, medals, summarizeTree, validSelection } from './achievements.js';

const capture = { player:'player1', move:{type:'capture', data:{chain:[{},{},{},{}]}} };
const placement = {player:'player2',move:{type:'placement',data:{isolatedCaptures:['black','gray','gray']}}};
const game = {
  id:1, side:1, user1_id:1, user2_id:2, rated:true, winner:1, win_type:'mixed', board_size:37,
  updated_at:new Date('2027-01-01T00:33:00Z'), moves:[{jumps:5},{isolation:3,lastIsolation:true}],
};
const results = (...games) => evaluate(games,[],'Europe/Moscow');

describe('achievement collection',()=>{
  it('has 42 distinct engravings, 20 titles and 40 core medals',()=>{
    expect(new Set(medals.map(m=>m.id)).size).toBe(42);
    expect(medals.filter(m=>m.title.length)).toHaveLength(20);
    expect(medals.filter(m=>m.group!==7)).toHaveLength(40);
  });
  it('uses the main line and credits the player who made each move',()=>{
    const tree = {children:[{...capture,children:[placement]}, {...capture,player:'player2'}]};
    expect(summarizeTree(JSON.stringify(tree))).toEqual(game.moves);
    const {earned}=results(game);
    for(const key of ['double','triple','devour','chain','night','newyear']) expect(earned[key].room).toBe(1);
    expect(earned.island).toBeUndefined();
    expect(results({...game,side:2,winner:2}).earned.last).toBeDefined();
    expect(results({...game,side:2,winner:2,win_type:'time'}).earned.last).toBeUndefined();
  });
  it('does not grant competitive medals for friendly, custom, self or aborted games',()=>{
    const {earned}=results({...game,rated:false},{...game,winner:0},{...game,setup_json:'{}'},{...game,user2_id:1});
    expect(earned.debut).toBeDefined();
    expect(earned.blood).toBeDefined();
    expect(earned.chain).toBeUndefined();
    expect(earned.balance).toBeUndefined();
    expect(earned.night).toBeUndefined();
  });
  it('keeps first unlock dates, skips casual games and resets a run on a rated loss',()=>{
    const {earned,stats}=results(game,game,{...game,winner:2,rated:false},{...game,id:3},game,{...game,winner:2},game);
    expect(earned.wave.room).toBe(3);
    expect(earned.unstoppable).toBeUndefined();
    expect(stats.streak).toBe(4);
    expect(stats.wins).toBe(5);
  });
  it('counts only ranked tournaments with six active players',()=>{
    const t={id:2,place:1,active:6,rated:true,finishes_at:game.updated_at};
    const {stats,earned}=evaluate([], [{...t,rated:false},{...t,active:5},t]);
    expect(stats.champion).toBe(1);
    expect(earned.podium.tournament).toBe(2);
  });
  it('restricts favorites and titles to earned medals',()=>{
    const {earned}=results(game);
    const check=(favorites,title)=>validSelection({favorites,title},earned);
    expect(check(['debut'],'chain')).toBe(true);
    expect(check(['debut'],'debut')).toBe(false);
    expect(check(['debut','debut'],null)).toBe(false);
    expect(check(['champion'],null)).toBe(false);
    expect(check(['debut','double','triple','chain'],null)).toBe(false);
  });
});
