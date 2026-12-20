import {describe,expect,it} from "vitest";
import {acceptsOrders,operationUpdate} from "./availability";
describe("P2-AV1",()=>{
  const now=Date.parse("2030-01-01T00:00:00Z"),until=new Date(now+5).toISOString();
  it("expires exactly at the deadline without lifting unrelated restrictions",()=>{
    const row={isAvailable:true,...operationUpdate({state:"TEMPORARY",until},null,now)};
    expect(acceptsOrders(row,now+4)).toBe(false);
    expect(acceptsOrders(row,now+5)).toBe(true);
    expect(acceptsOrders({...row,isAvailable:false},now+8)).toBe(false);
    expect(operationUpdate({visible:false},null)).toEqual({isActive:false});
    expect(operationUpdate({state:"UNAVAILABLE"},null)).toEqual({isAvailable:false,unavailableUntil:null});
    expect(operationUpdate({state:"AVAILABLE"},null)).toEqual({isAvailable:true,unavailableUntil:null});
    expect(operationUpdate(undefined,null)).toEqual({});
  });
  it.each([null,{},[],{state:"TEMPORARY"},{state:"UNAVAILABLE",until},{until},{state:"AVAILABLE",isActive:true},
    {state:"TEMPORARY",until:"2030-02-31T10:00:00.000Z"},{state:"TEMPORARY",until:new Date(now).toISOString()},
    {state:"TEMPORARY",until:"2030-12-01T10:00"},{visible:0}])("rejects invalid patches",patch=>{
    expect(()=>operationUpdate(patch as never,null,now)).toThrow();
  });
});
