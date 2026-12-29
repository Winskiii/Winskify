import { Skeleton, SkeletonGridCard } from '@/components/ui/Skeleton';

export default function AppRouteLoading() {
  return (
    <div className="w-full max-w-[1200px] mx-auto px-[15px] md:px-[33px] lg:px-[66px] py-[33px] flex flex-col gap-[33px]">
      <div className="border-b border-steel-gray pb-[15px] flex items-end justify-between gap-[15px]">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-[14px] w-[140px]" />
          <Skeleton className="h-[40px] w-[220px]" />
        </div>
        <Skeleton className="h-[24px] w-[160px]" />
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 gap-[22px]">
        <SkeletonGridCard />
        <SkeletonGridCard />
        <SkeletonGridCard />
        <SkeletonGridCard />
        <SkeletonGridCard />
        <SkeletonGridCard />
      </div>
    </div>
  );
}
