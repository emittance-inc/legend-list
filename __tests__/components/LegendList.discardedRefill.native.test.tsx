import { afterEach, expect, it } from "bun:test";
import "../setup";

import * as React from "react";
import { Text } from "react-native";

import { Platform } from "../../src/platform/Platform";
import { peek$, useStateContext } from "../../src/state/state";
import { assertLayoutInvariants, skipLayoutInvariants } from "../helpers/layoutInvariantHarness";
import TestRenderer, { act } from "../helpers/testRenderer";

const SIZE = 60;
const originalOS = Platform.OS;

afterEach(() => {
    Platform.OS = originalOS;
});

// Fabric measures synchronously in layout effects.
function measureRowsSynchronously({ viewRefs }: ReturnType<typeof useStateContext>) {
    if ((viewRefs as any).__measured) return;
    (viewRefs as any).__measured = true;
    const set = viewRefs.set.bind(viewRefs);
    viewRefs.set = (id: number, viewRef: any) => {
        Object.defineProperty(viewRef, "current", {
            configurable: true,
            get: () => ({ measure: (cb: any) => cb(0, 0, 300, SIZE) }),
            set: () => {},
        });
        return set(id, viewRef);
    };
}

it("shows the rows of a refilled list when React discards the first render of the refill", async () => {
    Platform.OS = "android";
    let ctx!: ReturnType<typeof useStateContext>;

    function Surface({ children, ref }: any) {
        ctx = useStateContext();
        measureRowsSynchronously(ctx);
        React.useImperativeHandle(ref, () => ({
            getCurrentScrollOffset: () => 0,
            getScrollableNode: () => ({}),
            measure: (cb: any) => cb(0, 0, 300, 600),
            scrollTo: () => {},
        }));
        return <>{children}</>;
    }

    let suspended: Promise<void> | undefined;
    let resume: (() => void) | undefined;
    // Suspends after the list has rendered, so React throws that render away and renders again.
    function SuspendOnce({ active }: { active: boolean }) {
        if (active && !suspended) {
            suspended = new Promise((resolve) => {
                resume = resolve;
            });
        }
        if (active) React.use(suspended!);
        return null;
    }

    const { LegendList } = await import("../../src/components/LegendList?discarded-refill");
    let setIds!: (ids: string[]) => void;
    let suspendRefill = false;
    function App() {
        const [ids, setState] = React.useState(["a"]);
        setIds = setState;
        // An uncommitted render keeps no memo, so the retry gets new item objects, as with a refetched query.
        const data = React.useMemo(() => ids.map((id) => ({ id })), [ids]);
        return (
            <React.Suspense fallback={null}>
                <LegendList
                    data={data}
                    estimatedItemSize={SIZE}
                    keyExtractor={(item: { id: string }) => item.id}
                    maintainVisibleContentPosition={false}
                    recycleItems
                    renderItem={({ item }: { item: { id: string } }) => <Text>{item.id}</Text>}
                    renderScrollComponent={(props: any) => <Surface {...props} />}
                />
                <SuspendOnce active={suspendRefill && ids.length > 0} />
            </React.Suspense>
        );
    }

    let renderer: ReturnType<typeof TestRenderer.create>;
    await act(async () => {
        renderer = TestRenderer.create(<App />);
    });
    expect(peek$(ctx, "readyToRender")).toBe(true);

    await act(async () => React.startTransition(() => setIds([])));
    suspendRefill = true;
    // The discarded render leaves its data in the list state while the empty list is still on screen.
    skipLayoutInvariants();
    await act(async () => React.startTransition(() => setIds(["a"])));
    expect(resume).toBeDefined();
    await act(async () => resume!());

    expect(ctx.state.props.data).toHaveLength(1);
    // The container layer is transparent until this is true.
    expect(peek$(ctx, "readyToRender")).toBe(true);
    assertLayoutInvariants();

    await act(async () => renderer.unmount());
});

it("shows the rows when React discards an empty render and the list goes back to the same data", async () => {
    Platform.OS = "android";
    let ctx!: ReturnType<typeof useStateContext>;

    function Surface({ children, ref }: any) {
        ctx = useStateContext();
        measureRowsSynchronously(ctx);
        React.useImperativeHandle(ref, () => ({
            getCurrentScrollOffset: () => 0,
            getScrollableNode: () => ({}),
            measure: (cb: any) => cb(0, 0, 300, 600),
            scrollTo: () => {},
        }));
        return <>{children}</>;
    }

    const never = new Promise<void>(() => {});
    // Suspends after the list has rendered, so React never commits the empty list.
    function SuspendWhen({ active }: { active: boolean }) {
        if (active) React.use(never);
        return null;
    }

    const { LegendList } = await import("../../src/components/LegendList?discarded-empty");
    const filled = [{ id: "a" }];
    const empty: typeof filled = [];
    let setData!: (data: typeof filled) => void;
    function App() {
        // A new object each time, as with a refetched query: React skips the render for an unchanged state.
        const [{ data }, setState] = React.useState({ data: filled });
        setData = (next) => setState({ data: next });
        return (
            <React.Suspense fallback={null}>
                <LegendList
                    data={data}
                    estimatedItemSize={SIZE}
                    keyExtractor={(item: { id: string }) => item.id}
                    maintainVisibleContentPosition={false}
                    recycleItems
                    renderItem={({ item }: { item: { id: string } }) => <Text>{item.id}</Text>}
                    renderScrollComponent={(props: any) => <Surface {...props} />}
                />
                <SuspendWhen active={data === empty} />
            </React.Suspense>
        );
    }

    let renderer: ReturnType<typeof TestRenderer.create>;
    await act(async () => {
        renderer = TestRenderer.create(<App />);
    });
    expect(peek$(ctx, "readyToRender")).toBe(true);

    // The discarded render leaves its data in the list state while the filled list is still on screen.
    skipLayoutInvariants();
    await act(async () => React.startTransition(() => setData(empty)));
    expect(ctx.state.props.data).toHaveLength(0);
    await act(async () => React.startTransition(() => setData(filled)));

    expect(ctx.state.props.data).toHaveLength(1);
    expect(peek$(ctx, "readyToRender")).toBe(true);
    assertLayoutInvariants();

    await act(async () => renderer.unmount());
});
