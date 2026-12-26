export default async function handler(req, res, options = {}) {
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ ok:false,error:'METHOD_NOT_ALLOWED' }); }
  const env=options.env||process.env;const connectionString=options.sql?'injected':env.DATABASE_URL;if(!connectionString)return res.status(503).json({ok:false,error:'DATABASE_URL_MISSING'});
  try {
    let sql=options.sql;if(!sql){const {neon}=await import('@neondatabase/serverless');sql=neon(connectionString,{fetchOptions:{signal:AbortSignal.timeout(3000)}});}
    const rows=await sql`SELECT offer_id,name,description,unit_quantity,unit,price_minor,currency,fulfillment_method,status,sort_order,min_order_quantity,max_order_quantity,campaign_capacity,updated_at FROM preview_member_offer ORDER BY sort_order ASC`;
    // Public tap count per offer. A failure here must never take the catalog down, so it falls back to zero.
    const interest=new Map();try{for(const r of await sql`SELECT offer_id,count(*)::int AS n FROM offer_intent_response GROUP BY offer_id`)interest.set(String(r.offer_id),Number(r.n));}catch{}
    const offers=rows.map(row=>({interestCount:interest.get(String(row.offer_id))??0,offerId:String(row.offer_id),name:String(row.name),description:String(row.description),unitQuantity:Number(row.unit_quantity),unit:String(row.unit),priceMinor:row.price_minor===null?null:Number(row.price_minor),currency:row.currency===null?null:String(row.currency),fulfillmentMethod:String(row.fulfillment_method),status:String(row.status),sortOrder:Number(row.sort_order),minOrderQuantity:row.min_order_quantity===null?null:Number(row.min_order_quantity),maxOrderQuantity:row.max_order_quantity===null?null:Number(row.max_order_quantity),campaignCapacity:row.campaign_capacity===null?null:Number(row.campaign_capacity),updatedAt:String(row.updated_at)}));
    res.setHeader('Cache-Control','no-store');return res.status(200).json({ok:true,source:'neon-server',offers});
  } catch(error){console.error('Neon offer query failed',{name:error?.name,message:error?.message});return res.status(503).json({ok:false,error:'NEON_OFFERS_FETCH_FAILED'});}
}
