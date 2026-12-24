// Only completed business operations belong in the activity feed. Match the
// registered Express route, never a client-supplied URL or arbitrary payload.
const rules = new Map();
function group(contextTag, subContext, recordType, entries) {
  for (const [route, action, project] of entries)
    rules.set(route, { contextTag, subContext, recordType, action, project });
}
const record = (id, name, details = {}) => ({id, name, details});
const byId = ({params}) => record(params.id);
const deal = ({params}, out) => record(params.id || out.deal?.id, out.deal?.title, {
  stage: out.deal?.stage, amount: out.deal?.amount,
});
const file = ({params}, out) => record(params.id, out.typeCode, {fileId:out.id});
group('CRM','CUSTOMER','DEAL',[
 ['POST /crm/deals','DEAL_CREATED',deal],
 ['PUT /crm/deals/:id','DEAL_UPDATED',deal],
 ['PUT /crm/deals/:id/stage','DEAL_STAGE_CHANGED',deal],
 ['DELETE /crm/deals/:id','DEAL_DELETED',byId],
 ['POST /crm/deals/:id/notes','DEAL_NOTE_ADDED',byId],
 ['POST /crm/deals/:id/tasks','DEAL_FOLLOW_UP_CREATED',({params},out)=>record(params.id,null,{taskId:out.id})],
 ['PUT /crm/tasks/:taskId','DEAL_FOLLOW_UP_UPDATED',({params,body})=>record(params.taskId,null,{done:body.done,dueDate:body.dueDate})],
 ['DELETE /crm/tasks/:taskId','DEAL_FOLLOW_UP_DELETED',({params})=>record(params.taskId)],
 ['POST /crm/deals/:id/customer','DEAL_CUSTOMER_LINKED',({params},out)=>record(params.id,null,{customerId:out.customerId,created:out.created})],
 ['POST /crm/deals/:id/quotation','DEAL_QUOTATION_LINKED',({params,body},out)=>record(params.id,out.deal?.title,{quotationId:body.quotationId})],
 ['POST /crm/deals/:id/documents','DEAL_DOCUMENT_LINKED',({params,body},out)=>record(params.id,out.deal?.title,{documentId:body.documentId,type:body.type})],
 ['POST /crm/deals/:id/documents/create','DEAL_DOCUMENT_GENERATED',file],
 ['POST /crm/deals/:id/documents/upload','DEAL_DOCUMENT_UPLOADED',file],
]);

const payment = (_, {payment:p})=>record(p.id,p.receiptNo,{orderId:p.orderId,amount:p.amount,mode:p.mode});
group('SALES','ORDER','PAYMENT',[
 ['POST /payments','PAYMENT_RECEIVED',payment],
 ['POST /payments/:id/cancel','PAYMENT_CANCELLED',payment],
]);
const dispatch = ({params},out)=> record(out.dispatch?.id || params.dispatchId,out.dispatch?.dispatchNumber,{
 orderId:out.dispatch?.orderId || params.orderId || out.orders?.[0]?.id,
 orderNo:out.dispatch?.orderNo || out.orders?.[0]?.orderNo,
 orderStatus:out.orderStatus, invoiceNo:out.invoice?.invoiceNo,
 quotationId:out.dispatch?.quotationId,fullyDispatched:out.fullyDispatched,
});
group('SALES','ORDER','DISPATCH',[
 ['POST /order/:id/dispatch','DISPATCH_CREATED',dispatch],
 ['POST /quotation/:id/dispatches','QUOTATION_DISPATCH_CREATED',dispatch],
 ['POST /order/dispatch/:dispatchId/delivered','DISPATCH_DELIVERED',dispatch],
 ['POST /order/:orderId/dispatches/:dispatchId/delivered','DISPATCH_DELIVERED',dispatch],
]);
const pass=({params},out)=>record(out.id||params.id,out.gpNo,{orderId:out.orderId});
group('SALES','ORDER','GATE_PASS',[
 ['POST /order/gate-passes','GATE_PASS_CREATED',pass],
 ['PUT /order/gate-passes/:id','GATE_PASS_UPDATED',pass],
 ['DELETE /order/gate-passes/:id','GATE_PASS_DELETED',pass],
]);
group('SALES','ORDER','ORDER',[
 ['PUT /order/update-team','ORDER_TEAM_UPDATED',({body})=>record(body.id,null,{teamId:body.assignedTeamId})],
 ['POST /order/:orderId/receiving-document','RECEIVING_DOCUMENT_UPLOADED',({params})=>record(params.orderId)],
 ['DELETE /order/:orderId/credit-note/:creditNoteId','CREDIT_NOTE_CANCELLED',({params})=>record(params.creditNoteId,null,{orderId:params.orderId})],
 ['POST /order/:orderId/credit-note/:creditNoteId/document','CREDIT_NOTE_DOCUMENT_UPLOADED',({params})=>record(params.creditNoteId,null,{orderId:params.orderId})],
]);
group('SALES','QUOTATION','QUOTATION',[
 ['POST /quotation/:id/restore/:version','QUOTATION_VERSION_RESTORED',({params})=>record(params.id,null,{version:params.version})],
 ['POST /quotation/:id/followups','QUOTATION_FOLLOW_UP_ADDED',({params},out)=>record(params.id,null,{followUpId:out.followUp?.id})],
]);
group('PROCUREMENT','PURCHASE_ORDER','PURCHASE_ORDER',[
 ['POST /purchase-orders/:id/receive','GOODS_RECEIVED',({params},out)=>record(params.id,out.po?.poNumber,{receipt:out.grn?.grnNo,status:out.po?.status,ordersFilled:out.ordersFilled})],
]);

const entry=({body,params},out)=>out.message==='Stock entry already recorded'?null:record(body.productId,null,{
 type:out.type,quantity:Math.trunc(Number(body.quantity)),warehouseId:body.warehouseId,
 fromWarehouseId:body.fromWarehouseId,toWarehouseId:body.toWarehouseId,countId:params.id,
});
const adjustment=({params},out)=>record(params.productId,out.product?.name,{change:out.inventoryHistory?.change});
group('INVENTORY','PRODUCT','STOCK',[
 ['POST /products/:productId/add-stock','STOCK_ADDED',adjustment],
 ['POST /products/:productId/remove-stock','STOCK_REMOVED',adjustment],
 ['POST /stock/ops/entry','STOCK_ENTRY_RECORDED',entry],
 ['POST /stock/counts/:id/entries','STOCK_ENTRY_RECORDED',entry],
 ['POST /stock/adjust','STOCK_ADJUSTED',({body})=>record(body.productId,null,{change:body.change,warehouseId:body.warehouseId})],
 ['POST /stock/transfer','STOCK_TRANSFERRED',entry],
 ['POST /stock/reallocate','RESERVATION_REALLOCATED',({body})=>record(body.productId,null,{quantity:body.quantity,fromOrderId:body.fromOrderId,toOrderId:body.toOrderId})],
 ['POST /stock/counts','STOCK_COUNT_CREATED',(_,out)=>out.resumed?null:record(out.data.id,out.data.countNo,{lines:out.lines})],
 ['POST /stock/counts/:id/approve','STOCK_COUNT_APPROVED',({params},out)=>record(params.id,null,{productsChanged:out.changed})],
]);
const warehouse=(_,out)=>record(out.data.id,out.data.name,{code:out.data.code,active:out.data.active});
group('INVENTORY','PRODUCT','WAREHOUSE',[
 ['POST /stock/warehouses','WAREHOUSE_CREATED',warehouse],
 ['PUT /stock/warehouses/:id','WAREHOUSE_UPDATED',warehouse],
]);

const product=({params},out)=>record(params.productId||out.product?.productId,out.product?.name);
const bulk=(_,out)=>out.productIds?.length?record(null,null,{products:out.productIds.length}):null;
group('CATALOG','PRODUCT','PRODUCT',[
 ['POST /products','PRODUCT_CREATED',product],
 ['PUT /products/:productId','PRODUCT_UPDATED',product],
 ['DELETE /products/:productId','PRODUCT_DELETED',product],
 ['PATCH /products/:productId/featured','PRODUCT_FEATURED_UPDATED',product],
 ['PATCH /products/:productId/primary-image','PRODUCT_IMAGE_UPDATED',product],
 ['POST /products/inventory-bulk/update','PRODUCTS_UPDATED',bulk],
 ['POST /products/inventory-bulk/delete','PRODUCTS_DELETED',bulk],
 ['POST /products/pricing/commit','PRODUCT_PRICES_UPDATED',(_,out)=>out.count||out.created?record(null,null,{updated:out.count,created:out.created}):null],
]);
group('INVENTORY','PRODUCT','STOCK',[
 ['POST /products/bulk-inventory-update','BULK_STOCK_UPDATED',(_,out)=>out.successCount?record(null,null,{updated:out.successCount,failed:out.failedCount}):null],
]);
group('CATALOG','BRAND','BRAND',[
 ['POST /products/onboard-brand/commit','BRAND_ONBOARDED',(_,out)=>record(out.brandId,out.brandName)],
]);
const category=({params},out)=>{
 const row=out.category||out.data;
 return record(params.id||row?.categoryId||row?.id,row?.name||row?.categoryName);
};
group('CATALOG','CATEGORY','CATEGORY',[
 ['POST /category','CATEGORY_CREATED',category],
 ['PUT /category/:id','CATEGORY_UPDATED',category],
 ['DELETE /category/:id','CATEGORY_DELETED',byId],
 ['POST /parent-categories','PARENT_CATEGORY_CREATED',category],
 ['PUT /parent-categories/:id','PARENT_CATEGORY_UPDATED',category],
 ['DELETE /parent-categories/:id','PARENT_CATEGORY_DELETED',byId],
]);

const self=({user})=>record(user.userId,user.name);
group('AUTH','USER','USER',[
 ['PUT /user','PROFILE_UPDATED',self],
 ['POST /user/photo','PROFILE_PHOTO_UPDATED',self],
 ['POST /user/report/:userId','USER_REPORTED',({params})=>record(params.userId)],
 ['PUT /user/:userId','USER_UPDATED',({params},out)=>record(params.userId,out.data?.name)],
]);
const team=({params},out)=>record(params.teamId||out.team?.teamId,out.team?.teamName||out.team?.name);
group('SYSTEM','TEAM','TEAM',[
 ['POST /teams/create','TEAM_CREATED',team],
 ['PUT /teams/update/:teamId','TEAM_UPDATED',team],
 ['DELETE /teams/delete/:teamId','TEAM_DELETED',team],
 ['POST /teams/members/add','TEAM_MEMBER_ADDED',({body})=>record(body.teamId,null,{memberId:body.userId})],
 ['PUT /teams/members/update/:memberId','TEAM_MEMBER_UPDATED',({params})=>record(params.memberId)],
 ['DELETE /teams/members/remove/:memberId','TEAM_MEMBER_REMOVED',({params})=>record(params.memberId)],
]);
const permission=({params},out)=>record(params.permissionId||out.permission?.permissionId,out.permission?.name);
const grant=({body})=>record(body.roleId,null,{permissionId:body.permissionId});
group('SYSTEM','USER','PERMISSION',[
 ['POST /permission','PERMISSION_CREATED',permission],
 ['PUT /permission/:permissionId','PERMISSION_UPDATED',permission],
 ['DELETE /permission/:permissionId','PERMISSION_DELETED',permission],
 ['POST /permission/assign-permission','PERMISSION_ASSIGNED',grant],
 ['POST /permission/remove-permission','PERMISSION_REMOVED',grant],
 ['POST /role-permissions/assign-permission','PERMISSION_ASSIGNED',grant],
 ['POST /role-permissions/remove-permission','PERMISSION_REMOVED',grant],
]);
const documentType=(_,out)=>record(null,out.data.name,{code:out.data.code});
group('SYSTEM','USER','SETTINGS',[
 ['PUT /settings/:key','SETTINGS_UPDATED',({params})=>record(null,params.key)],
 ['POST /settings/document-types','DOCUMENT_TYPE_CREATED',documentType],
 ['PUT /settings/document-types/:code','DOCUMENT_TYPE_UPDATED',documentType],
]);

function eventFor(req, result) {
 if(!req.user?.userId || !result || result.success===false || result.ok===false || result.skipped===true) return;
 if(typeof req.route?.path!=='string')return;
 const path=(req.baseUrl.slice('/api'.length)+req.route.path).replace(/\/$/,'');
 const rule=rules.get(req.method+' '+path);
 if(!rule)return;
 const row=rule.project(req,result);
 if(!row)return;
 const {contextTag,subContext,recordType,action}=rule;
 const scalar=value=>['number','boolean','string'].includes(typeof value)?String(value).trim().slice(0,160):'';
 const id=scalar(row.id);
 const name=scalar(row.name);
 const details=Object.fromEntries(Object.entries(row.details).filter(([,v])=>scalar(v)).map(([k,v])=>[k,typeof v==='string'?scalar(v):v]));
 const summary=Object.entries(details).map(([key,value])=>key.replace(/([A-Z])/g,' $1').toLowerCase()+' '+value);
 const title=action[0]+action.slice(1).toLowerCase().replaceAll('_',' ');
 return {
  userId:req.user.userId,contextTag,subContext,action,
  entityId:/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)?id:null,
  entityName:name||id||recordType.toLowerCase().replaceAll('_',' '),
  description:[title,...summary].join(' · '),
  metadata:{recordType,...(id?{recordId:id}:{}),...details},
 };
}

// Capture the matched route while Express still has its params. Do not log
// failed responses, disconnected clients or a second copy of an existing event.
function businessActivity(write){
 return (req,res,next)=>{
  if(!['POST','PUT','PATCH','DELETE'].includes(req.method))return next();
  const json=res.json;
  res.json=function(result){
   res.json=json;
   if(res.statusCode>=200&&res.statusCode<300){
    try{
     const event=eventFor(req,result);
     if(event)res.once('finish',()=>{
      if(res.statusCode>=200&&res.statusCode<300)
        Promise.resolve().then(()=>write({...event,req})).catch(()=>console.error('Activity write failed',event.action));
     });
    }catch{console.error('Could not prepare business activity');}
   }
   return json.call(this,result);
  };
  next();
 };
}
module.exports={businessActivity,eventFor};

