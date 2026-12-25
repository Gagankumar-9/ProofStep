import {
  ProblemSpecSchema,
  type Difficulty,
  type ProblemSpec,
} from "@/lib/domain/types";

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object") {
    Object.freeze(value);
    for (const key of Object.keys(value)) {
      const child = (value as Record<string, unknown>)[key];
      if (child !== null && typeof child === "object" && !Object.isFrozen(child)) {
        deepFreeze(child);
      }
    }
  }
  return value;
}

const RAW_PROBLEMS: ProblemSpec[] = [
  {
    id: "warehouse-dock-allocation",
    slug: "warehouse-dock-allocation",
    title: "Warehouse Dock Allocation",
    category: "Greedy & Heaps",
    difficulty: "Intermediate",
    estimatedMinutes: 20,
    statement:
      "An automated distribution hub schedules n freight deliveries represented as half-open time intervals [start_i, end_i) in minutes. A delivery occupying a loading bay from start until end releases the bay at exact minute end, so another truck arriving at minute end can immediately reuse that same bay. Compute the minimum number of concurrent loading docks required so that no delivery waits.",
    inputFormat: "deliveries: Array<[number, number]> where each pair is [start, end)",
    outputFormat: "integer representing the minimum concurrent docks required",
    pedagogicalGoal:
      "Recognize why sorting by arrival time combined with a min-heap of active departure times computes peak concurrency in O(n log n).",
    constraints: [
      "1 <= deliveries.length <= 10^5",
      "0 <= start_i < end_i <= 10^9",
      "Half-open intervals [a, b) and [b, c) do not overlap and require only 1 dock.",
      "Input deliveries are not guaranteed to be sorted by arrival or departure time.",
    ],
    examples: [
      {
        input: "deliveries = [[30, 75], [0, 50], [60, 150]]",
        output: "2",
        explanation:
          "Sorted intervals are [0, 50], [30, 75], and [60, 150]. Interval [30, 75] overlaps [0, 50] so 2 docks are needed; [60, 150] reuses the dock freed at minute 50.",
      },
      {
        input: "deliveries = [[10, 20], [20, 30], [30, 40]]",
        output: "1",
        explanation:
          "Each delivery arrives at or after the exact minute the previous delivery departs, so one dock suffices.",
      },
    ],
    hiddenEdgeCases: [
      {
        id: "edge-1",
        name: "Exact boundary handoff",
        input: "deliveries = [[5, 10], [10, 15]]",
        expectedBehavior: "Returns 1 because minute 10 frees the dock before reuse.",
        whyItBreaksNaive:
          "Using nextStart <= earliestEnd instead of nextStart < earliestEnd falsely treats touching intervals as overlapping.",
      },
      {
        id: "edge-2",
        name: "Unsorted overlapping arrivals",
        input: "deliveries = [[15, 25], [0, 10], [5, 20]]",
        expectedBehavior: "Sorts by start time first and returns 2.",
        whyItBreaksNaive:
          "Greedy scans over unsorted intervals miss overlaps between [0, 10] and [5, 20] or allocate extra docks.",
      },
      {
        id: "edge-3",
        name: "Long anchor interval enclosing disjoint deliveries",
        input: "deliveries = [[0, 100], [10, 20], [30, 40], [50, 60]]",
        expectedBehavior: "Returns 2 because [0, 100] stays open while the three short intervals reuse the second dock.",
        whyItBreaksNaive:
          "Sorting solely by end time or popping all docks at once loses track of the still-active [0, 100] dock.",
      },
    ],
    dataStructureTradeoffs: [
      {
        structure: "Sort by Start Time + Min-Heap of End Times",
        timeComplexity: "O(n log n)",
        spaceComplexity: "O(n)",
        verdict: "optimal",
        reasoning:
          "Sorting orders arrivals chronologically; querying and popping only the earliest end time in O(log n) mirrors true dock reuse.",
      },
      {
        structure: "Separate Sorted Start and End Event Arrays",
        timeComplexity: "O(n log n)",
        spaceComplexity: "O(n)",
        verdict: "viable",
        reasoning:
          "Two-pointer sweep over sorted start and end timestamps computes peak overlap in O(n log n), though it does not track individual dock IDs.",
      },
      {
        structure: "Pairwise Interval Comparison",
        timeComplexity: "O(n^2)",
        spaceComplexity: "O(1)",
        verdict: "bottleneck",
        reasoning:
          "Checking all pairs exceeds the time budget at n = 10^5 and fails to identify global simultaneous overlap without tracking active endpoints.",
      },
    ],
    referenceTrace: {
      inputLabel: "deliveries = [[30, 75], [0, 50], [60, 150], [70, 90]]",
      steps: [
        {
          stepNumber: 1,
          title: "Sort deliveries by start time",
          lineFocus: "sorted = sortByStart(deliveries)",
          variables: { count: "4", maxDocks: "0" },
          structureName: "minHeap",
          structureState: ["(empty)"],
          note: "Order intervals as [0, 50], [30, 75], [60, 150], [70, 90].",
        },
        {
          stepNumber: 2,
          title: "Assign first truck to Dock 1",
          lineFocus: "heap.push(50)",
          variables: { interval: "[0, 50]", minEnd: "none", maxDocks: "1" },
          structureName: "minHeap",
          structureState: ["50"],
          note: "Heap is empty, so push end time 50 and record maxDocks = 1.",
        },
        {
          stepNumber: 3,
          title: "Allocate Dock 2 on overlap",
          lineFocus: "if (start < heap.peek()) heap.push(end)",
          variables: { interval: "[30, 75]", minEnd: "50", maxDocks: "2" },
          structureName: "minHeap",
          structureState: ["50", "75"],
          note: "Arrival 30 < earliest end 50; cannot reuse Dock 1, so open Dock 2.",
        },
        {
          stepNumber: 4,
          title: "Reuse Dock 1 after minute 50",
          lineFocus: "if (start >= heap.peek()) { heap.pop(); heap.push(end); }",
          variables: { interval: "[60, 150]", minEnd: "50", maxDocks: "2" },
          structureName: "minHeap",
          structureState: ["75", "150"],
          note: "Arrival 60 >= 50; pop 50 and push 150, keeping dock count at 2.",
        },
        {
          stepNumber: 5,
          title: "Allocate Dock 3 for overlapping arrival",
          lineFocus: "if (start < heap.peek()) heap.push(end)",
          variables: { interval: "[70, 90]", minEnd: "75", maxDocks: "3" },
          structureName: "minHeap",
          structureState: ["75", "90", "150"],
          note: "Arrival 70 < earliest end 75; push 90, raising peak docks to 3.",
        },
        {
          stepNumber: 6,
          title: "Finalize minimum dock count",
          lineFocus: "return heap.size()",
          variables: { activeDocks: "3", answer: "3" },
          structureName: "minHeap",
          structureState: ["75", "90", "150"],
          note: "All deliveries processed; minimum concurrent docks required is 3.",
        },
      ],
    },
    canonicalConcepts: [
      "Chronological event sweep",
      "Earliest-release min-heap invariant",
      "Half-open interval boundary handling",
    ],
    isCustom: false,
  },
  {
    id: "telemetry-anomaly-window",
    slug: "telemetry-anomaly-window",
    title: "Telemetry Anomaly Window",
    category: "Sliding Window",
    difficulty: "Challenging",
    estimatedMinutes: 25,
    statement:
      "Given an integer array cpuLoads of length n representing per-second CPU delta measurements (which may include negative calibration offsets) and a positive window size k, return an array containing the maximum value within every contiguous window of length k from index 0 to n - k.",
    inputFormat: "cpuLoads: number[], k: number (1 <= k <= cpuLoads.length)",
    outputFormat: "number[] of length n - k + 1 with each window maximum",
    pedagogicalGoal:
      "Maintain a monotonic decreasing index deque so every element enters and leaves in amortized O(1) time without rescanning windows.",
    constraints: [
      "1 <= k <= cpuLoads.length <= 10^5",
      "-10^4 <= cpuLoads[i] <= 10^4",
      "Target complexity is strictly O(n) time because O(nk) degrades to 2.5e9 operations at k = 50000.",
    ],
    examples: [
      {
        input: "cpuLoads = [1, 3, -1, -3, 5, 3, 6, 7], k = 3",
        output: "[3, 3, 5, 5, 6, 7]",
        explanation:
          "The 6 windows of size 3 have maxima max(1,3,-1)=3, max(3,-1,-3)=3, max(-1,-3,5)=5, max(-3,5,3)=5, max(5,3,6)=6, and max(3,6,7)=7.",
      },
      {
        input: "cpuLoads = [9, 7, 5, 3], k = 2",
        output: "[9, 7, 5]",
        explanation:
          "As each leading element falls outside the 2-element window, the next smaller element becomes the active maximum.",
      },
    ],
    hiddenEdgeCases: [
      {
        id: "edge-1",
        name: "Strictly decreasing stream",
        input: "cpuLoads = [10, 9, 8, 7, 6], k = 3",
        expectedBehavior: "Evicts front index when front <= i - k and outputs [10, 9, 8].",
        whyItBreaksNaive:
          "Failing to expire out-of-window front indices leaves 10 stuck as the maximum for every subsequent window.",
      },
      {
        id: "edge-2",
        name: "Duplicate maxima across window boundaries",
        input: "cpuLoads = [4, 4, 2, 4], k = 2",
        expectedBehavior: "Stores indices rather than raw values and outputs [4, 4, 4].",
        whyItBreaksNaive:
          "Storing values in a deque or evicting by value equality removes the remaining in-window 4 when the earlier 4 slides out.",
      },
      {
        id: "edge-3",
        name: "All-negative calibration offsets",
        input: "cpuLoads = [-8, -3, -5], k = 2",
        expectedBehavior: "Outputs [-3, -3] without assuming a zero floor.",
        whyItBreaksNaive:
          "Initializing the window maximum variable to 0 returns 0 instead of the true negative peak.",
      },
    ],
    dataStructureTradeoffs: [
      {
        structure: "Monotonic Decreasing Index Deque",
        timeComplexity: "O(n)",
        spaceComplexity: "O(k)",
        verdict: "optimal",
        reasoning:
          "Each index is pushed once and popped at most once from either end, keeping front as the current in-window maximum in O(1) amortized per step.",
      },
      {
        structure: "Max-Heap with Lazy Index Expiration",
        timeComplexity: "O(n log n)",
        spaceComplexity: "O(n)",
        verdict: "viable",
        reasoning:
          "Stores (value, index) pairs and pops stale tops only when exposed at the heap root, adding an O(log n) factor.",
      },
      {
        structure: "Nested Window Linear Rescan",
        timeComplexity: "O(nk)",
        spaceComplexity: "O(1)",
        verdict: "bottleneck",
        reasoning:
          "Scanning k elements per slide exceeds time limits when k scales proportionally to n.",
      },
    ],
    referenceTrace: {
      inputLabel: "cpuLoads = [4, 2, 5, 3], k = 2",
      steps: [
        {
          stepNumber: 1,
          title: "Push first index into deque",
          lineFocus: "deque.pushBack(0)",
          variables: { i: "0", val: "4", output: "[]" },
          structureName: "indexDeque",
          structureState: ["0 (val=4)"],
          note: "Window of size 2 not yet formed; index 0 sits at the front.",
        },
        {
          stepNumber: 2,
          title: "Append smaller value and emit first window",
          lineFocus: "deque.pushBack(1); out.push(nums[deque.front()])",
          variables: { i: "1", val: "2", output: "[4]" },
          structureName: "indexDeque",
          structureState: ["0 (val=4)", "1 (val=2)"],
          note: "2 < 4 preserves decreasing order; first window [4, 2] yields 4.",
        },
        {
          stepNumber: 3,
          title: "Expire stale front and pop smaller tails",
          lineFocus: "while (nums[deque.back()] <= val) deque.popBack()",
          variables: { i: "2", val: "5", expiredIdx: "0" },
          structureName: "indexDeque",
          structureState: ["2 (val=5)"],
          note: "Front index 0 <= 2 - 2 expires; pop index 1 (2 <= 5); push index 2.",
        },
        {
          stepNumber: 4,
          title: "Record second window maximum",
          lineFocus: "out.push(nums[deque.front()])",
          variables: { i: "2", val: "5", output: "[4, 5]" },
          structureName: "indexDeque",
          structureState: ["2 (val=5)"],
          note: "Window [2, 5] reads front index 2, appending 5 to output.",
        },
        {
          stepNumber: 5,
          title: "Process final element and emit result",
          lineFocus: "deque.pushBack(3); out.push(nums[deque.front()])",
          variables: { i: "3", val: "3", output: "[4, 5, 5]" },
          structureName: "indexDeque",
          structureState: ["2 (val=5)", "3 (val=3)"],
          note: "Front index 2 remains inside [2..3]; 3 < 5 enters back; final window yields 5.",
        },
      ],
    },
    canonicalConcepts: [
      "Monotonic decreasing invariant",
      "Index-based window expiration",
      "Amortized O(1) sliding window evaluation",
    ],
    isCustom: false,
  },
  {
    id: "subarray-budget-balancer",
    slug: "subarray-budget-balancer",
    title: "Subarray Budget Balancer",
    category: "Prefix Sums & Hashing",
    difficulty: "Intermediate",
    estimatedMinutes: 20,
    statement:
      "Given an integer array deltas representing sequential ledger adjustments (credits as positive values, debits as negative values, and zero entries) along with a target net balance k, count the total number of non-empty contiguous subarrays whose element sum equals k.",
    inputFormat: "deltas: number[], k: number",
    outputFormat: "integer count of contiguous subarrays summing to k",
    pedagogicalGoal:
      "Explain why negative numbers invalidate two-pointer sliding windows and how a prefix-sum frequency hash map counts exact matches in O(n).",
    constraints: [
      "1 <= deltas.length <= 10^5",
      "-10^4 <= deltas[i] <= 10^4 (negative entries are allowed)",
      "-10^9 <= k <= 10^9",
    ],
    examples: [
      {
        input: "deltas = [1, 2, 3, -3, 3], k = 3",
        output: "5",
        explanation:
          "Five contiguous segments sum to 3: [1, 2], [3] (index 2), [1, 2, 3, -3], [3, -3, 3], and [3] (index 4).",
      },
      {
        input: "deltas = [0, 0, 0], k = 0",
        output: "6",
        explanation:
          "All 6 non-empty contiguous subarrays sum to 0, requiring frequency accumulation rather than boolean presence.",
      },
    ],
    hiddenEdgeCases: [
      {
        id: "edge-1",
        name: "Negative adjustments breaking monotonicity",
        input: "deltas = [3, -2, 2, 1], k = 4",
        expectedBehavior: "Finds [3, -2, 2, 1] by hashing prefix - k and returns 1.",
        whyItBreaksNaive:
          "Two-pointer windows shrink or expand assuming sums strictly rise when adding elements, missing paths across negative dips.",
      },
      {
        id: "edge-2",
        name: "Subarray anchored at index 0",
        input: "deltas = [5, -1, 1], k = 5",
        expectedBehavior: "Counts both [5] and [5, -1, 1] using pre-seeded freq[0] = 1, returning 2.",
        whyItBreaksNaive:
          "Omitting freq.set(0, 1) before the loop drops every qualifying subarray beginning at index 0.",
      },
      {
        id: "edge-3",
        name: "Repeated zero-sum prefix collisions",
        input: "deltas = [0, 0, 0], k = 0",
        expectedBehavior: "Accumulates multiplicity of matching prefixes to return 6.",
        whyItBreaksNaive:
          "Using a Set of seen prefix sums instead of a frequency counter increments count by 1 per match instead of freq[prefix - k].",
      },
    ],
    dataStructureTradeoffs: [
      {
        structure: "Running Prefix Sum + Frequency Hash Map",
        timeComplexity: "O(n)",
        spaceComplexity: "O(n)",
        verdict: "optimal",
        reasoning:
          "Uses the identity sum(i..j) = prefix[j] - prefix[i - 1] = k to count all prior prefix indices matching prefix - k in O(1) expected time.",
      },
      {
        structure: "Prefix Array + Pairwise Enumeration",
        timeComplexity: "O(n^2)",
        spaceComplexity: "O(n)",
        verdict: "bottleneck",
        reasoning:
          "Computes each subarray sum in O(1), but testing n(n + 1)/2 pairs exceeds time limits when n reaches 10^5.",
      },
      {
        structure: "Two-Pointer Sliding Window",
        timeComplexity: "O(n)",
        spaceComplexity: "O(1)",
        verdict: "bottleneck",
        reasoning:
          "Logically invalid whenever negative adjustments exist because neither shrinking left nor advancing right predicts sum direction.",
      },
    ],
    referenceTrace: {
      inputLabel: "deltas = [2, -2, 2, 1], k = 3",
      steps: [
        {
          stepNumber: 1,
          title: "Seed empty prefix frequency",
          lineFocus: "freq.set(0, 1)",
          variables: { i: "-", prefix: "0", count: "0" },
          structureName: "prefixFreq",
          structureState: ["0: 1"],
          note: "Seed sum 0 with count 1 so subarrays starting at index 0 are counted.",
        },
        {
          stepNumber: 2,
          title: "Add first credit",
          lineFocus: "prefix += 2; count += freq.get(-1) ?? 0",
          variables: { i: "0", val: "2", prefix: "2", count: "0" },
          structureName: "prefixFreq",
          structureState: ["0: 1", "2: 1"],
          note: "Need prefix - k = -1 (0 matches); record prefix 2 once.",
        },
        {
          stepNumber: 3,
          title: "Cancel back to prefix 0",
          lineFocus: "prefix += -2; freq.set(0, 2)",
          variables: { i: "1", val: "-2", prefix: "0", count: "0" },
          structureName: "prefixFreq",
          structureState: ["0: 2", "2: 1"],
          note: "Need -3 (0 matches); prefix 0 now appears twice (empty and [2, -2]).",
        },
        {
          stepNumber: 4,
          title: "Revisit prefix 2",
          lineFocus: "prefix += 2; freq.set(2, 2)",
          variables: { i: "2", val: "2", prefix: "2", count: "0" },
          structureName: "prefixFreq",
          structureState: ["0: 2", "2: 2"],
          note: "Need -1 (0 matches); increment frequency of prefix 2 to 2.",
        },
        {
          stepNumber: 5,
          title: "Match target prefix difference",
          lineFocus: "prefix += 1; count += freq.get(0)",
          variables: { i: "3", val: "1", prefix: "3", count: "2" },
          structureName: "prefixFreq",
          structureState: ["0: 2", "2: 2", "3: 1"],
          note: "Need 3 - 3 = 0; freq[0] = 2 counts both [2, -2, 2, 1] and [2, 1].",
        },
      ],
    },
    canonicalConcepts: [
      "Prefix-sum algebraic identity",
      "Zero-prefix base seeding",
      "Multiplicity tracking for negative deltas",
    ],
    isCustom: false,
  },
  {
    id: "build-dependency-resolver",
    slug: "build-dependency-resolver",
    title: "Build Dependency Resolver",
    category: "Graphs & Ordering",
    difficulty: "Intermediate",
    estimatedMinutes: 20,
    statement:
      "A monorepo contains n packages labeled 0 through n - 1 and directed dependency pairs [pkg, prereq], indicating that package prereq must be compiled strictly before package pkg. Return any valid topological build sequence containing all n packages, or return an empty array [] if a circular dependency prevents a complete build.",
    inputFormat: "n: number, dependencies: Array<[number, number]>",
    outputFormat: "number[] valid build order of length n, or [] on cycle",
    pedagogicalGoal:
      "Construct a directed prerequisite graph and verify how Kahn's in-degree queue resolves valid dependency order and catches cycles when emitted count < n.",
    constraints: [
      "1 <= n <= 10^4",
      "0 <= dependencies.length <= 5 * 10^4",
      "Graph may be disconnected, contain duplicate edges, or include self-dependencies [x, x].",
    ],
    examples: [
      {
        input: "n = 4, dependencies = [[1, 0], [2, 0], [3, 1], [3, 2]]",
        output: "[0, 1, 2, 3]",
        explanation:
          "Package 0 has no prerequisites; once built, packages 1 and 2 become ready, unlocking package 3 last.",
      },
      {
        input: "n = 3, dependencies = [[0, 1], [1, 2], [2, 0]]",
        output: "[]",
        explanation:
          "All three packages wait in a directed cycle with in-degree 1, so zero nodes enter the queue.",
      },
    ],
    hiddenEdgeCases: [
      {
        id: "edge-1",
        name: "Self-dependency cycle",
        input: "n = 2, dependencies = [[1, 1]]",
        expectedBehavior: "Emits 0 first, leaves node 1 at in-degree 1, and returns [].",
        whyItBreaksNaive:
          "Ignoring self-edges or skipping the final order.length === n check emits [0] as a partial build.",
      },
      {
        id: "edge-2",
        name: "Disconnected graph with isolated cycle",
        input: "n = 4, dependencies = [[1, 0], [2, 3], [3, 2]]",
        expectedBehavior: "Detects that only 2 of 4 nodes resolved and returns [].",
        whyItBreaksNaive:
          "Starting traversal from node 0 alone builds [0, 1] without discovering the cycle between 2 and 3.",
      },
      {
        id: "edge-3",
        name: "Duplicate dependency edges",
        input: "n = 2, dependencies = [[1, 0], [1, 0]]",
        expectedBehavior: "Matches in-degree increments to adjacency insertions so [0, 1] succeeds.",
        whyItBreaksNaive:
          "Deduplicating the adjacency list into a Set while incrementing inDegree twice traps node 1 at inDegree = 1.",
      },
    ],
    dataStructureTradeoffs: [
      {
        structure: "Adjacency List + In-Degree Array + FIFO Queue (Kahn's Algorithm)",
        timeComplexity: "O(V + E)",
        spaceComplexity: "O(V + E)",
        verdict: "optimal",
        reasoning:
          "Processes ready packages iteratively in linear time without recursion stack overflow and detects any cycle via order.length < n.",
      },
      {
        structure: "3-Color DFS Post-Order Traversal",
        timeComplexity: "O(V + E)",
        spaceComplexity: "O(V + E)",
        verdict: "viable",
        reasoning:
          "Also runs in O(V + E) using unvisited/visiting/visited states, though recursive implementations risk call-stack overflow at n = 10^4.",
      },
      {
        structure: "Repeated Full Scan for Zero In-Degree Vertices",
        timeComplexity: "O(V^2 + E)",
        spaceComplexity: "O(V + E)",
        verdict: "bottleneck",
        reasoning:
          "Re-scanning all V nodes after each package emission performs up to 10^8 checks when n = 10^4.",
      },
    ],
    referenceTrace: {
      inputLabel: "n = 4, dependencies = [[1, 0], [2, 1], [3, 1]]",
      steps: [
        {
          stepNumber: 1,
          title: "Initialize graph and enqueue zero-in-degree nodes",
          lineFocus: "if (inDegree[u] === 0) queue.push(u)",
          variables: { inDegree: "[0,1,1,1]", order: "[]" },
          structureName: "readyQueue",
          structureState: ["0"],
          note: "Edges are 0->1, 1->2, 1->3. Only package 0 starts with inDegree 0.",
        },
        {
          stepNumber: 2,
          title: "Build package 0 and unlock package 1",
          lineFocus: "inDegree[1]--; if (inDegree[1] === 0) queue.push(1)",
          variables: { current: "0", inDegree: "[0,0,1,1]", order: "[0]" },
          structureName: "readyQueue",
          structureState: ["1"],
          note: "Pop 0 into order; decrement neighbor 1 to inDegree 0 and enqueue 1.",
        },
        {
          stepNumber: 3,
          title: "Build package 1 and unlock dependents",
          lineFocus: "for (v of adj[1]) if (--inDegree[v] === 0) queue.push(v)",
          variables: { current: "1", inDegree: "[0,0,0,0]", order: "[0,1]" },
          structureName: "readyQueue",
          structureState: ["2", "3"],
          note: "Pop 1; both dependents 2 and 3 drop to inDegree 0 and enter queue.",
        },
        {
          stepNumber: 4,
          title: "Emit leaf package 2",
          lineFocus: "order.push(queue.shift())",
          variables: { current: "2", order: "[0,1,2]" },
          structureName: "readyQueue",
          structureState: ["3"],
          note: "Pop 2; it has no downstream dependents.",
        },
        {
          stepNumber: 5,
          title: "Emit leaf package 3 and verify full count",
          lineFocus: "return order.length === n ? order : []",
          variables: { current: "3", order: "[0,1,2,3]" },
          structureName: "readyQueue",
          structureState: ["completed (4/4)"],
          note: "Pop 3; order.length === 4 matches n, confirming an acyclic build.",
        },
      ],
    },
    canonicalConcepts: [
      "Directed prerequisite orientation",
      "In-degree readiness invariant",
      "Cycle detection via emitted vertex count",
    ],
    isCustom: false,
  },
  {
    id: "config-scope-validator",
    slug: "config-scope-validator",
    title: "Config Scope Validator",
    category: "Stacks & Parsing",
    difficulty: "Foundational",
    estimatedMinutes: 15,
    statement:
      "A configuration linter validates delimiter nesting across parentheses (), square brackets [], and curly braces {} while ignoring alphanumeric tokens and whitespace. Return \"VALID\" if every scope opens and closes in strict Last-In-First-Out order; otherwise return \"ERROR:<index>\" indicating the 0-based index of the first mismatched or stray closing delimiter, or the index of the innermost unclosed opening delimiter if input ends prematurely.",
    inputFormat: "source: string of ASCII characters",
    outputFormat: "\"VALID\" or \"ERROR:<index>\"",
    pedagogicalGoal:
      "Prove why delimiter nesting requires LIFO stack history with stored indices rather than frequency counters.",
    constraints: [
      "0 <= source.length <= 10^5",
      "Only (), [], and {} are treated as scope delimiters; other characters are skipped.",
      "Interleaved scopes such as \"([)]\" are invalid even when delimiter counts balance.",
    ],
    examples: [
      {
        input: "source = \"{a:[b(c)]}\"",
        output: "\"VALID\"",
        explanation:
          "Delimiters open in order {, [, ( and close in exact reverse order ), ], }.",
      },
      {
        input: "source = \"([)]\"",
        output: "\"ERROR:2\"",
        explanation:
          "Index 2 contains ')', which mismatches the most recent unclosed opener '[' pushed at index 1.",
      },
    ],
    hiddenEdgeCases: [
      {
        id: "edge-1",
        name: "Cross-nested interleaved scopes",
        input: "source = \"([)]\"",
        expectedBehavior: "Detects LIFO mismatch at index 2 and returns \"ERROR:2\".",
        whyItBreaksNaive:
          "Per-delimiter count balances incorrectly pass because total '(' equals ')' and '[' equals ']'.",
      },
      {
        id: "edge-2",
        name: "Stray closing delimiter on empty stack",
        input: "source = \"}abc\"",
        expectedBehavior: "Recognizes empty stack before popping and returns \"ERROR:0\".",
        whyItBreaksNaive:
          "Popping an unguarded empty stack triggers undefined property access or fails to report index 0.",
      },
      {
        id: "edge-3",
        name: "Unclosed opener remaining at EOF",
        input: "source = \"{[()\"",
        expectedBehavior: "Returns \"ERROR:1\" pointing to the unclosed '[' at index 1.",
        whyItBreaksNaive:
          "Pushing only characters onto the stack without their source indices prevents locating the unclosed opener at EOF.",
      },
    ],
    dataStructureTradeoffs: [
      {
        structure: "LIFO Stack of (Delimiter, Index) Pairs",
        timeComplexity: "O(n)",
        spaceComplexity: "O(n)",
        verdict: "optimal",
        reasoning:
          "Each character is scanned once; O(1) push and pop enforce strict LIFO scope ordering while preserving exact failure indices.",
      },
      {
        structure: "Three Independent Type Counters",
        timeComplexity: "O(n)",
        spaceComplexity: "O(1)",
        verdict: "bottleneck",
        reasoning:
          "Fails correctness completely because counters cannot enforce nesting order across distinct delimiter types.",
      },
      {
        structure: "Iterative Substring Pair Stripping",
        timeComplexity: "O(n^2)",
        spaceComplexity: "O(n)",
        verdict: "bottleneck",
        reasoning:
          "Repeatedly deleting adjacent pairs incurs quadratic string copies and destroys original character indices.",
      },
    ],
    referenceTrace: {
      inputLabel: "source = \"{[(])}\"",
      steps: [
        {
          stepNumber: 1,
          title: "Push outer brace at index 0",
          lineFocus: "stack.push({ char: '{', idx: 0 })",
          variables: { i: "0", ch: "{", status: "scanning" },
          structureName: "scopeStack",
          structureState: ["{ @0"],
          note: "Opening brace enters stack with index 0.",
        },
        {
          stepNumber: 2,
          title: "Push square bracket at index 1",
          lineFocus: "stack.push({ char: '[', idx: 1 })",
          variables: { i: "1", ch: "[", status: "scanning" },
          structureName: "scopeStack",
          structureState: ["{ @0", "[ @1"],
          note: "Opening bracket enters above '{'.",
        },
        {
          stepNumber: 3,
          title: "Push parenthesis at index 2",
          lineFocus: "stack.push({ char: '(', idx: 2 })",
          variables: { i: "2", ch: "(", status: "scanning" },
          structureName: "scopeStack",
          structureState: ["{ @0", "[ @1", "( @2"],
          note: "Innermost active scope is '(' opened at index 2.",
        },
        {
          stepNumber: 4,
          title: "Detect closing mismatch at index 3",
          lineFocus: "if (expectedClose(top.char) !== ch) return `ERROR:${i}`",
          variables: { i: "3", ch: "]", expected: ")" },
          structureName: "scopeStack",
          structureState: ["{ @0", "[ @1", "( @2"],
          note: "Encountered ']', but top of stack '(' expects ')'.",
        },
        {
          stepNumber: 5,
          title: "Halt and report first mismatch index",
          lineFocus: "return \"ERROR:3\"",
          variables: { result: "ERROR:3" },
          structureName: "scopeStack",
          structureState: ["halted @ index 3"],
          note: "Return ERROR:3 immediately without continuing to remaining tokens.",
        },
      ],
    },
    canonicalConcepts: [
      "LIFO nesting invariant",
      "Empty-stack guard on closers",
      "Index tracking for diagnostic reporting",
    ],
    isCustom: false,
  },
  {
    id: "minimum-relay-hops",
    slug: "minimum-relay-hops",
    title: "Minimum Relay Hops",
    category: "Graphs & Shortest Path",
    difficulty: "Intermediate",
    estimatedMinutes: 20,
    statement:
      "An unweighted wireless mesh network is arranged on an R x C grid where 0 denotes an active relay node and 1 denotes an offline blocked node. Starting from top-left (0, 0), a signal moves orthogonally (up, down, left, right) by 1 hop per edge. Return the minimum number of relay hops required to reach the gateway at (R - 1, C - 1), or -1 if either endpoint is blocked or no path exists.",
    inputFormat: "grid: number[][] of 0s and 1s with dimensions R x C",
    outputFormat: "integer minimum hop count, or -1 if unreachable",
    pedagogicalGoal:
      "Establish why Breadth-First Search guarantees shortest unweighted path distance on its first visit and why visited marking must happen at enqueue time.",
    constraints: [
      "1 <= R, C <= 500 (up to 250,000 total grid cells)",
      "Only 4 orthogonal neighbors are permitted per hop (no diagonals).",
      "Return -1 if grid[0][0] === 1 or grid[R - 1][C - 1] === 1.",
    ],
    examples: [
      {
        input: "grid = [[0, 0, 1], [1, 0, 0], [1, 1, 0]]",
        output: "4",
        explanation:
          "Shortest path (0,0) -> (0,1) -> (1,1) -> (1,2) -> (2,2) traverses 4 orthogonal edges.",
      },
      {
        input: "grid = [[0, 1], [1, 0]]",
        output: "-1",
        explanation:
          "Diagonal movement is forbidden and both orthogonal neighbors of (0,0) are blocked.",
      },
    ],
    hiddenEdgeCases: [
      {
        id: "edge-1",
        name: "Blocked start or destination endpoint",
        input: "grid = [[1, 0], [0, 0]]",
        expectedBehavior: "Fails fast on endpoint check and returns -1.",
        whyItBreaksNaive:
          "Starting BFS without validating grid[0][0] === 0 explores neighbors from an offline origin.",
      },
      {
        id: "edge-2",
        name: "Single-cell open grid",
        input: "grid = [[0]]",
        expectedBehavior: "Start equals gateway, returning 0 hops.",
        whyItBreaksNaive:
          "Checking destination only when enqueueing neighbors skips (0,0) and returns -1 on a 1x1 grid.",
      },
      {
        id: "edge-3",
        name: "Marking visited on pop instead of enqueue",
        input: "grid = 500x500 open grid of all 0s",
        expectedBehavior: "Marks cells visited before pushing onto queue so each cell enters at most once.",
        whyItBreaksNaive:
          "Deferring visited marking until dequeue causes multiple predecessors to enqueue the same diagonal wavefront repeatedly, exploding time and memory.",
      },
    ],
    dataStructureTradeoffs: [
      {
        structure: "Breadth-First Search (FIFO Queue + Visited Matrix)",
        timeComplexity: "O(R * C)",
        spaceComplexity: "O(R * C)",
        verdict: "optimal",
        reasoning:
          "Expands cells in monotonically non-decreasing hop layers, guaranteeing the earliest discovery of (R-1, C-1) is shortest in linear grid time.",
      },
      {
        structure: "Dijkstra Priority Queue",
        timeComplexity: "O(R * C * log(R * C))",
        spaceComplexity: "O(R * C)",
        verdict: "viable",
        reasoning:
          "Produces the correct hop count on unit edges, but heap push/pop log factors add unnecessary overhead over a plain FIFO queue.",
      },
      {
        structure: "Depth-First Search with Backtracking",
        timeComplexity: "O(4^(R * C))",
        spaceComplexity: "O(R * C)",
        verdict: "bottleneck",
        reasoning:
          "DFS finds an arbitrary path rather than the shortest path; minimizing across all simple paths explodes exponentially.",
      },
    ],
    referenceTrace: {
      inputLabel: "grid = [[0, 0], [1, 0]]",
      steps: [
        {
          stepNumber: 1,
          title: "Validate endpoints and enqueue origin",
          lineFocus: "visited[0][0] = true; queue.push([0, 0, 0])",
          variables: { R: "2", C: "2", hops: "0" },
          structureName: "bfsQueue",
          structureState: ["(0,0, d=0)"],
          note: "Origin and gateway are both open; mark (0,0) visited at distance 0.",
        },
        {
          stepNumber: 2,
          title: "Expand origin neighbors",
          lineFocus: "dequeue (0,0, d=0); check (1,0) and (0,1)",
          variables: { r: "0", c: "0", d: "0" },
          structureName: "bfsQueue",
          structureState: ["(0,1, d=1)"],
          note: "(1,0) is blocked (1); mark open neighbor (0,1) visited and enqueue at distance 1.",
        },
        {
          stepNumber: 3,
          title: "Expand hop-1 relay and reach gateway",
          lineFocus: "dequeue (0,1, d=1); enqueue open (1,1, d=2)",
          variables: { r: "0", c: "1", d: "1" },
          structureName: "bfsQueue",
          structureState: ["(1,1, d=2)"],
          note: "Neighbor (1,1) is unvisited and open; mark visited and enqueue at distance 2.",
        },
        {
          stepNumber: 4,
          title: "Confirm gateway coordinates on dequeue",
          lineFocus: "if (r === R - 1 && c === C - 1) return d",
          variables: { r: "1", c: "1", d: "2" },
          structureName: "bfsQueue",
          structureState: ["reached (1,1) @ d=2"],
          note: "Gateway reached in strictly minimum 2 relay hops.",
        },
        {
          stepNumber: 5,
          title: "Return optimal hop distance",
          lineFocus: "return 2",
          variables: { answer: "2" },
          structureName: "bfsQueue",
          structureState: ["visited: (0,0), (0,1), (1,1)"],
          note: "Search terminates immediately upon first gateway visit.",
        },
      ],
    },
    canonicalConcepts: [
      "Unweighted level-order optimality",
      "Enqueue-time visited marking",
      "Grid boundary and endpoint validation",
    ],
    isCustom: false,
  },
  {
    id: "cargo-ferry-planner",
    slug: "cargo-ferry-planner",
    title: "Cargo Ferry Capacity Planner",
    category: "Dynamic Programming",
    difficulty: "Challenging",
    estimatedMinutes: 25,
    statement:
      "A logistics ferry supports a maximum total load of capacity kilograms using indivisible cargo containers. Each container i has weight weights[i] and shipment value values[i] and may be loaded at most once (0/1 selection). Compute the maximum achievable shipment value without exceeding capacity.",
    inputFormat: "weights: number[], values: number[], capacity: number",
    outputFormat: "integer maximum shipment value within capacity",
    pedagogicalGoal:
      "Contrast greedy density selection against 0/1 Knapsack dynamic programming and explain why descending capacity iteration prevents item reuse.",
    constraints: [
      "1 <= weights.length === values.length <= 200",
      "1 <= weights[i] <= 1000 and 0 <= values[i] <= 10^6",
      "0 <= capacity <= 10^4 (containers cannot be split fractionally)",
    ],
    examples: [
      {
        input: "weights = [10, 20, 30], values = [60, 100, 120], capacity = 50",
        output: "220",
        explanation:
          "Selecting containers of weights 20 and 30 achieves value 100 + 120 = 220, whereas greedy density picks 10 + 20 for only 160.",
      },
      {
        input: "weights = [6, 4, 4], values = [7, 4, 4], capacity = 8",
        output: "8",
        explanation:
          "Taking both weight-4 containers yields value 8, beating the higher-ratio weight-6 item worth 7.",
      },
    ],
    hiddenEdgeCases: [
      {
        id: "edge-1",
        name: "Greedy value-to-weight counterexample",
        input: "weights = [6, 4, 4], values = [7, 4, 4], capacity = 8",
        expectedBehavior: "Evaluates full weight subproblems to return 8.",
        whyItBreaksNaive:
          "Greedy selection picks weight 6 (ratio 1.167) and strands 2 kg of unusable capacity.",
      },
      {
        id: "edge-2",
        name: "Ascending capacity loop reusing items",
        input: "weights = [3, 4], values = [5, 6], capacity = 6",
        expectedBehavior: "Scans w from capacity down to weights[i] so output is 6, not 10.",
        whyItBreaksNaive:
          "Iterating capacity w ascending updates dp[6] using already-updated dp[3], turning 0/1 Knapsack into Unbounded Knapsack.",
      },
      {
        id: "edge-3",
        name: "Container heavier than capacity",
        input: "weights = [15, 4], values = [100, 10], capacity = 5",
        expectedBehavior: "Skips out-of-capacity items cleanly and returns 10.",
        whyItBreaksNaive:
          "Failing to guard w >= weights[i] indexes negative dp positions or aborts evaluation for remaining lighter items.",
      },
    ],
    dataStructureTradeoffs: [
      {
        structure: "1D Rolling DP Table (Descending Capacity Sweep)",
        timeComplexity: "O(n * W)",
        spaceComplexity: "O(W)",
        verdict: "optimal",
        reasoning:
          "Iterating w from W down to weight[i] reads strictly from the prior item state in O(W) memory while testing every capacity transition.",
      },
      {
        structure: "2D DP Matrix dp[i][w]",
        timeComplexity: "O(n * W)",
        spaceComplexity: "O(n * W)",
        verdict: "viable",
        reasoning:
          "Equally optimal in runtime and simplifies chosen-item backtracking, at higher O(n * W) memory usage.",
      },
      {
        structure: "Greedy Sort by Value-to-Weight Ratio",
        timeComplexity: "O(n log n)",
        spaceComplexity: "O(1)",
        verdict: "bottleneck",
        reasoning:
          "Incorrect for 0/1 indivisibility because picking dense items can leave slack capacity that blocks higher-value combinations.",
      },
    ],
    referenceTrace: {
      inputLabel: "weights = [3, 2, 2], values = [5, 3, 3], capacity = 4",
      steps: [
        {
          stepNumber: 1,
          title: "Initialize DP table for capacities 0..4",
          lineFocus: "dp = new Array(capacity + 1).fill(0)",
          variables: { item: "-", cap: "4" },
          structureName: "dp",
          structureState: ["w0:0", "w1:0", "w2:0", "w3:0", "w4:0"],
          note: "Zero value is achievable at every capacity before loading any container.",
        },
        {
          stepNumber: 2,
          title: "Transition item 0 (weight 3, value 5)",
          lineFocus: "for (w = 4; w >= 3; w--) dp[w] = max(dp[w], dp[w - 3] + 5)",
          variables: { item: "0 (w=3, v=5)", dp3: "5", dp4: "5" },
          structureName: "dp",
          structureState: ["w0:0", "w1:0", "w2:0", "w3:5", "w4:5"],
          note: "Descending loop sets dp[4] and dp[3] to 5 using prior empty state.",
        },
        {
          stepNumber: 3,
          title: "Transition item 1 (weight 2, value 3)",
          lineFocus: "for (w = 4; w >= 2; w--) dp[w] = max(dp[w], dp[w - 2] + 3)",
          variables: { item: "1 (w=2, v=3)", dp2: "3", dp4: "5" },
          structureName: "dp",
          structureState: ["w0:0", "w1:0", "w2:3", "w3:5", "w4:5"],
          note: "At w=4, max(5, dp[2]+3 = 3) stays 5; at w=2, dp[2] improves to 3.",
        },
        {
          stepNumber: 4,
          title: "Transition item 2 (weight 2, value 3)",
          lineFocus: "for (w = 4; w >= 2; w--) dp[w] = max(dp[w], dp[w - 2] + 3)",
          variables: { item: "2 (w=2, v=3)", dp4: "6" },
          structureName: "dp",
          structureState: ["w0:0", "w1:0", "w2:3", "w3:5", "w4:6"],
          note: "At w=4, dp[2] + 3 = 3 + 3 = 6 beats 5, pairing items 1 and 2.",
        },
        {
          stepNumber: 5,
          title: "Read optimal capacity value",
          lineFocus: "return dp[capacity]",
          variables: { answer: "6" },
          structureName: "dp",
          structureState: ["dp[4] = 6"],
          note: "Returns 6, outperforming the greedy item-0 selection of 5.",
        },
      ],
    },
    canonicalConcepts: [
      "0/1 capacity state transition",
      "Descending capacity loop invariant",
      "Counterexamples to greedy ratio selection",
    ],
    isCustom: false,
  },
  {
    id: "release-threshold-search",
    slug: "release-threshold-search",
    title: "Release Threshold Search",
    category: "Binary Search",
    difficulty: "Foundational",
    estimatedMinutes: 15,
    statement:
      "An engineering release pipeline must deploy n ordered service artifacts with sizes batches[0..n-1] within at most days release windows. Artifacts must ship strictly in their given sequence without splitting an individual artifact across windows. Find the minimum integer daily throughput cap required to deploy every artifact in at most days windows.",
    inputFormat: "batches: number[], days: number",
    outputFormat: "integer minimum daily throughput cap",
    pedagogicalGoal:
      "Identify monotonicity of the greedy day-count feasibility predicate over [max(batches), sum(batches)] to binary search the answer space.",
    constraints: [
      "1 <= days <= batches.length <= 5 * 10^4",
      "1 <= batches[i] <= 500",
      "Artifacts must remain in original contiguous order and cannot be sorted.",
    ],
    examples: [
      {
        input: "batches = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], days = 5",
        output: "15",
        explanation:
          "With cap = 15, days pack as [1..5], [6, 7], [8], [9], [10] in 5 days; cap = 14 requires 6 days.",
      },
      {
        input: "batches = [3, 2, 2, 4, 1, 4], days = 3",
        output: "6",
        explanation:
          "Cap = 6 ships in 3 days ([3, 2], [2, 4], [1, 4]), while cap = 5 overflows into 4 days.",
      },
    ],
    hiddenEdgeCases: [
      {
        id: "edge-1",
        name: "Lower bound smaller than largest single artifact",
        input: "batches = [10, 1, 1], days = 3",
        expectedBehavior: "Initializes lo = max(batches) = 10 and returns 10.",
        whyItBreaksNaive:
          "Setting lo = 0 or lo = 1 can mislead greedy packing when a batch exceeds candidate mid.",
      },
      {
        id: "edge-2",
        name: "One window per artifact boundary",
        input: "batches = [4, 12, 3], days = 3",
        expectedBehavior: "Converges lo = hi = 12.",
        whyItBreaksNaive:
          "Returning mid upon the first feasible guess instead of converging to the lower boundary yields a non-minimal cap.",
      },
      {
        id: "edge-3",
        name: "Single release window",
        input: "batches = [7, 8, 9], days = 1",
        expectedBehavior: "Includes sum(batches) = 24 in [lo, hi] and returns 24.",
        whyItBreaksNaive:
          "Using an exclusive upper bound hi = sum - 1 or faulty loop condition prevents reaching sum(batches).",
      },
    ],
    dataStructureTradeoffs: [
      {
        structure: "Binary Search on Capacity + Linear Greedy Partition Check",
        timeComplexity: "O(n log(sum - max))",
        spaceComplexity: "O(1)",
        verdict: "optimal",
        reasoning:
          "Feasibility is monotonic in capacity, shrinking the candidate range logarithmically while verifying each probe in one O(n) pass.",
      },
      {
        structure: "Linear Increment from max(batches)",
        timeComplexity: "O(n * sum)",
        spaceComplexity: "O(1)",
        verdict: "bottleneck",
        reasoning:
          "Testing every capacity sequentially performs up to 10^12 checks when sum reaches 2.5e7.",
      },
      {
        structure: "2D Contiguous Partition DP",
        timeComplexity: "O(n^2 * days)",
        spaceComplexity: "O(n * days)",
        verdict: "bottleneck",
        reasoning:
          "Quadratic transition states blow past memory and time limits when n = 5 * 10^4.",
      },
    ],
    referenceTrace: {
      inputLabel: "batches = [3, 2, 4], days = 2",
      steps: [
        {
          stepNumber: 1,
          title: "Establish monotonic capacity bounds",
          lineFocus: "lo = max(batches); hi = sum(batches)",
          variables: { lo: "4", hi: "9", days: "2" },
          structureName: "searchRange",
          structureState: ["[4 .. 9]"],
          note: "Minimum feasible cap cannot be below max batch 4 or above total sum 9.",
        },
        {
          stepNumber: 2,
          title: "Probe midpoint capacity 6",
          lineFocus: "mid = floor((4 + 9) / 2) = 6; daysNeeded(6) = 2",
          variables: { lo: "4", mid: "6", hi: "6", daysNeeded: "2" },
          structureName: "searchRange",
          structureState: ["[4 .. 6] (6 feasible: [3,2],[4])"],
          note: "6 fits within 2 days, so tighten hi = mid = 6.",
        },
        {
          stepNumber: 3,
          title: "Probe midpoint capacity 5",
          lineFocus: "mid = floor((4 + 6) / 2) = 5; daysNeeded(5) = 2",
          variables: { lo: "4", mid: "5", hi: "5", daysNeeded: "2" },
          structureName: "searchRange",
          structureState: ["[4 .. 5] (5 feasible: [3,2],[4])"],
          note: "5 also ships in 2 days ([3,2] and [4]), so tighten hi = 5.",
        },
        {
          stepNumber: 4,
          title: "Reject infeasible midpoint 4",
          lineFocus: "mid = floor((4 + 5) / 2) = 4; daysNeeded(4) = 3",
          variables: { lo: "5", mid: "4", hi: "5", daysNeeded: "3" },
          structureName: "searchRange",
          structureState: ["[5 .. 5] (4 infeasible: [3],[2],[4])"],
          note: "Cap 4 splits into 3 days > 2, so raise lo = mid + 1 = 5.",
        },
        {
          stepNumber: 5,
          title: "Converge on minimum threshold",
          lineFocus: "return lo",
          variables: { lo: "5", hi: "5", answer: "5" },
          structureName: "searchRange",
          structureState: ["converged = 5"],
          note: "Loop ends when lo === hi === 5, returning 5.",
        },
      ],
    },
    canonicalConcepts: [
      "Monotonic predicate on answer space",
      "Tight [max, sum] search bounds",
      "Greedy contiguous partition check",
    ],
    isCustom: false,
  },
];

// Validate and freeze every curated problem at module initialization.
export const CURATED_PROBLEMS: readonly ProblemSpec[] = deepFreeze(
  RAW_PROBLEMS.map((problem) => ProblemSpecSchema.parse(problem))
);

export const PROBLEM_CATEGORIES: readonly string[] = Object.freeze(
  Array.from(new Set(CURATED_PROBLEMS.map((problem) => problem.category)))
);

const CURATED_IDS = new Set(CURATED_PROBLEMS.map((problem) => problem.id));
const CURATED_SLUGS = new Set(CURATED_PROBLEMS.map((problem) => problem.slug));

export function getProblemById(id: string): ProblemSpec | undefined {
  return CURATED_PROBLEMS.find((problem) => problem.id === id);
}

export function getProblemBySlug(slug: string): ProblemSpec | undefined {
  return CURATED_PROBLEMS.find((problem) => problem.slug === slug);
}

export function filterProblems(filters: {
  query?: string;
  difficulty?: Difficulty;
  category?: string;
}): ProblemSpec[] {
  const normalizedQuery = filters.query?.trim().toLowerCase() ?? "";
  const normalizedCategory = filters.category?.trim().toLowerCase() ?? "";

  return CURATED_PROBLEMS.filter((problem) => {
    if (filters.difficulty && problem.difficulty !== filters.difficulty) {
      return false;
    }

    if (
      normalizedCategory.length > 0 &&
      problem.category.toLowerCase() !== normalizedCategory
    ) {
      return false;
    }

    if (normalizedQuery.length > 0) {
      const haystacks = [
        problem.title,
        problem.category,
        problem.statement,
        ...problem.canonicalConcepts,
      ];
      const matched = haystacks.some((field) =>
        field.toLowerCase().includes(normalizedQuery)
      );
      if (!matched) {
        return false;
      }
    }

    return true;
  });
}

/**
 * Resolves a problem strictly preferring authoritative curated records.
 * Ignores any client-supplied customProblem when problemId matches a curated problem,
 * and rejects custom specs violating custom-prefix, ID-match, or slug uniqueness checks.
 */
export function resolveProblemOrCustom(
  problemId: string,
  customProblem?: ProblemSpec
): ProblemSpec | null {
  const curated = getProblemById(problemId);
  if (curated) {
    return curated;
  }

  if (!customProblem) {
    return null;
  }

  const parsed = ProblemSpecSchema.safeParse(customProblem);
  if (!parsed.success) {
    return null;
  }

  const candidate = parsed.data;
  if (
    candidate.id !== problemId ||
    candidate.isCustom !== true ||
    !candidate.id.startsWith("custom-") ||
    CURATED_IDS.has(candidate.id) ||
    CURATED_SLUGS.has(candidate.slug)
  ) {
    return null;
  }

  return candidate;
}
