// biome-ignore lint/style/useImportType: Leaving this out makes it crash in some environments
import * as React from "react";

import { ContainerLayoutCoordinator } from "@/components/ContainerLayoutCoordinator";
import { ContainerSlot } from "@/components/ContainerSlot";
import { useFreshDataTransitionVisibility } from "@/hooks/useFreshDataTransitionVisibility";
import { useArr$, useListContext, useRenderEpoch, useStateContext } from "@/state/state";
import type { StickyHeaderConfig } from "@/types.base";
import { type GetRenderedItem, typedMemo } from "@/types.internal";
import { hasActiveInitialScroll } from "@/utils/hasActiveInitialScroll";
import { isHorizontalRTL } from "@/utils/rtl";

export interface ContainersProps<ItemT> {
    activeItemKeys: ReadonlySet<string> | undefined;
    contentRowGap?: number;
    footer?: React.ReactNode;
    footerFlexGrow?: number;
    freshDataTransitionEpoch: number;
    horizontal: boolean;
    recycleItems: boolean;
    renderRows?: boolean;
    ItemSeparatorComponent?: React.ComponentType<{ leadingItem: ItemT }>;
    getRenderedItem: GetRenderedItem;
    stickyHeaderConfig?: StickyHeaderConfig;
}

interface ContainersInnerProps {
    freshDataTransitionEpoch: number;
    horizontal: boolean;
    numColumns: number;
    children: React.ReactNode;
}

// biome-ignore lint/nursery/noShadow: const function name shadowing is intentional
const ContainersInner = typedMemo(function ContainersInner({
    freshDataTransitionEpoch,
    horizontal,
    numColumns,
    children,
}: ContainersInnerProps) {
    const { live, render: ctx } = useListContext();
    const isPrepared = ctx !== live;
    const columnWrapperStyle = ctx.columnWrapperStyle;
    const isHorizontalRTLList = isHorizontalRTL(ctx.state);
    const [otherAxisSize, readyToRender, totalSize] = useArr$(["otherAxisSize", "readyToRender", "totalSize"]);
    useRenderEpoch();
    const showEstimatedItems = !!ctx.state.hasEstimatedInitialLayout && !hasActiveInitialScroll(ctx.state);
    const canShowItems = !!readyToRender || showEstimatedItems;
    const isVisible = useFreshDataTransitionVisibility(canShowItems, freshDataTransitionEpoch, isPrepared);

    const style: React.CSSProperties = horizontal
        ? {
              direction: isHorizontalRTLList ? "ltr" : undefined,
              flexShrink: 0,
              minHeight: otherAxisSize,
              opacity: isVisible ? 1 : 0,
              position: "relative",
              width: totalSize,
          }
        : { height: totalSize, minWidth: otherAxisSize, opacity: isVisible ? 1 : 0, position: "relative" };

    if (!canShowItems && !isPrepared) {
        style.pointerEvents = "none";
    }

    if (columnWrapperStyle && numColumns > 1) {
        // Extract gap properties from columnWrapperStyle if available
        const { columnGap, rowGap, gap } = columnWrapperStyle;

        const gapX = columnGap || gap || 0;
        const gapY = rowGap || gap || 0;
        if (horizontal) {
            if (gapY) {
                style.marginTop = style.marginBottom = -gapY / 2;
            }
            if (gapX) {
                style.marginRight = -gapX;
            }
        } else {
            if (gapY) {
                style.marginBottom = -gapY;
            }
        }
    }

    return (
        <div style={style}>
            <ContainerLayoutCoordinator>{children}</ContainerLayoutCoordinator>
        </div>
    );
});

// biome-ignore lint/nursery/noShadow: const function name shadowing is intentional
export const Containers = typedMemo(function Containers<ItemT>({
    activeItemKeys,
    freshDataTransitionEpoch,
    horizontal,
    recycleItems,
    renderRows = true,
    ItemSeparatorComponent,
    getRenderedItem,
    stickyHeaderConfig,
}: ContainersProps<ItemT>) {
    const { containerVersions } = useStateContext().renderUpdate;
    const [numContainersPooled, numColumns] = useArr$(["numContainersPooled", "numColumns"]);
    useRenderEpoch();

    const containers: React.ReactNode[] = [];
    for (let i = 0; renderRows && i < numContainersPooled; i++) {
        containers.push(
            <ContainerSlot
                activeItemKeys={activeItemKeys}
                getRenderedItem={getRenderedItem}
                horizontal={horizontal}
                ItemSeparatorComponent={ItemSeparatorComponent}
                id={i}
                key={i}
                recycleItems={recycleItems}
                renderVersion={containerVersions[i]}
                // specifying inline separator makes Containers rerender on each data change
                // should we do memo of ItemSeparatorComponent?
                stickyHeaderConfig={stickyHeaderConfig}
            />,
        );
    }

    return (
        <ContainersInner
            freshDataTransitionEpoch={freshDataTransitionEpoch}
            horizontal={horizontal}
            numColumns={numColumns}
        >
            {containers}
        </ContainersInner>
    );
});
