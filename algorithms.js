"use strict";

// Inputs are draw records in reverse chronological order. No DOM or network access.
const Lottery = (() => {
  const methods = {
    random: "纯随机机选",
    frequency: "冷热号加权",
    gap: "遗漏值回归",
    bayes: "贝叶斯概率平滑"
  };
  const ALPHA = 5;
  const sum = values => values.reduce((a,b) => a+b, 0);
  const numbers = k => Array.from({length:k}, (_,i) => i+1);

  function uniformWeights(stats) {
    return stats.map(() => 1);
  }
  function frequencyWeights(stats, direction) {
    return stats.map(s => direction === "cold" ? 1/(1+s.count) : 1+s.count);
  }
  function gapWeights(stats) {
    return stats.map(s => Math.sqrt(1+s.gap));
  }
  function bayesWeights(stats) {
    // Symmetric Dirichlet prior. Red and blue have separate observation totals.
    const total = sum(stats.map(s => s.count)) + stats.length*ALPHA;
    return stats.map(s => (s.count+ALPHA)/total);
  }
  const weightFunctions = {
    random:uniformWeights, frequency:frequencyWeights, gap:gapWeights, bayes:bayesWeights
  };

  function weights(stats, method, direction) {
    // A common scale does not change the distribution. Mean 1 makes scores interpretable.
    const relative = group => {
      const w = weightFunctions[method](group,direction);
      const mean = sum(w)/w.length;
      return w.map(x => x/mean);
    };
    return {red:relative(stats.red),blue:relative(stats.blue)};
  }

  function buildPool({lo=21,hi=183,odds=[],big=[],banRed=[],banBlue=[]}={}) {
    const red = numbers(33).filter(x => !banRed.includes(x));
    const blue = numbers(16).filter(x => !banBlue.includes(x));
    if (lo>hi) throw Error("最小和值不能大于最大和值。");
    if (red.length<6 || !blue.length) throw Error("排除后至少需要保留 6 个红球和 1 个蓝球。");

    // Compile the allowed red subsets once. Node 0 rejects a path, node 1 accepts.
    // Ignore unrestricted dimensions to keep the usual unfiltered case very small.
    const prefix = [0], nodes = [null,null], memo = new Map();
    for (const x of red) prefix.push(prefix.at(-1)+x);
    function visit(i,left,total,odd,large) {
      if (!left) return Number((!odds.length || odds.includes(odd)) &&
                               (!big.length || big.includes(large)) &&
                               (ignoreSum || (total>=lo && total<=hi)));
      if (red.length-i<left) return 0;
      if (!ignoreSum && (total+prefix[i+left]-prefix[i]>hi ||
                         total+prefix.at(-1)-prefix[red.length-left]<lo)) return 0;
      if (odds.length && !odds.some(k => odd<=k && k<=odd+left)) return 0;
      if (big.length && !big.some(k => large<=k && k<=large+left)) return 0;
      const key = [i,left,total,odd,large].join("/");
      if (memo.has(key)) return memo.get(key);
      const x = red[i];
      const yes = visit(i+1,left-1,ignoreSum?0:total+x,
        odds.length?odd+x%2:0, big.length?large+Number(x>=17):0);
      const no = visit(i+1,left,total,odd,large);
      const id = yes ? nodes.push({x,yes,no})-1 : no;
      memo.set(key,id);
      return id;
    }
    const ignoreSum = lo===21 && hi===183;
    const root = visit(0,6,0,0,0);
    if (!root) throw Error("没有符合全部条件的组合，请放宽和值、比例或排除条件。");
    return {nodes,root,blue};
  }

  // A ticket's weight is the product of its seven ball weights. Sum the weights
  // bottom-up, then draw down the tree. No rejection loop, even at an exact sum.
  function sampler(pool,w,random) {
    const {nodes,root,blue} = pool;
    const mass = new Float64Array(nodes.length);
    mass[1] = sum(blue.map(x => w.blue[x-1]));
    for (let i=2;i<nodes.length;i++) {
      const {x,yes,no} = nodes[i];
      mass[i] = w.red[x-1]*mass[yes]+mass[no];
    }
    // Only materialize visited prefixes. Remove each chosen ticket from its
    // own path, leaving other combinations that share a suffix intact.
    const branch = id => ({id,remaining:mass[id]});
    const start = branch(root);
    function take(state,red) {
      if (state.id===1) {
        const options = state.options ??= blue.slice();
        let p = random()*state.remaining, i=0;
        while (i<options.length-1 && p>=w.blue[options[i]-1]) p-=w.blue[options[i++]-1];
        const [b] = options.splice(i,1);
        state.remaining = sum(options.map(x=>w.blue[x-1]));
        return b;
      }
      const {x,yes,no} = nodes[state.id];
      const include = state.include ??= branch(yes);
      const skip = state.skip ??= branch(no);
      const choose = random()*state.remaining < w.red[x-1]*include.remaining;
      if (choose) red.push(x);
      const b = take(choose ? include : skip,red);
      state.remaining = w.red[x-1]*include.remaining+skip.remaining;
      return b;
    }
    return () => {
      if (!start.remaining) return null;
      const red = [];
      const blueBall = take(start,red);
      return {red,blue:blueBall};
    };
  }

  function matchScore(t,w) {
    const factors = [...t.red.map(x => w.red[x-1]), w.blue[t.blue-1]];
    return Math.round(100*Math.pow(factors.reduce((a,b) => a*b,1),1/7));
  }

  function generate(pool,stats,method,direction,count,random=Math.random) {
    const w = weights(stats,method,direction);
    const draw = sampler(pool,w,random), tickets = [];
    for (let i=0;i<count;i++) {
      const t = draw();
      if (!t) break;
      tickets.push({...t,method,score:matchScore(t,w)});
    }
    return tickets;
  }

  // Fixed, per-round pseudo-random stream for repeatable paired backtests only.
  function seeded(seed) {
    let x = seed>>>0;
    return () => {
      x = (Math.imul(x,1664525)+1013904223)>>>0;
      return x/4294967296;
    };
  }

  function backtest(rows,windowSize,method,direction,pool,statsFor,limit=50) {
    const rounds = Math.min(limit,rows.length-1);
    if (rounds<1) throw Error("至少需要两期数据，才能用较早的记录回测下一期。");
    const baseline = buildPool();
    const result = () => ({red:Array(7).fill(0),blue:0});
    const selected = result(), control = result();
    function record(group,actual,prediction) {
      const hits = prediction.red.filter(x=>actual.red.includes(x)).length;
      group.red[hits]++;
      if (prediction.blue===actual.blue) group.blue++;
    }
    for (let i=rounds-1;i>=0;i--) {
      // Exclude the target draw and every draw more recent than the target.
      const stats = statsFor(rows.slice(i+1,i+1+windowSize));
      const seed = 1729 + i*104729;
      const sample = (filter,key) => sampler(filter,weights(stats,key,direction),seeded(seed))();
      record(selected,rows[i],sample(pool,method));
      record(control,rows[i],sample(baseline,"random"));
    }
    return {selected,control,rounds};
  }
  return {methods,buildPool,generate,backtest};
})();
