export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      banners: {
        Row: {
          alt_text: string
          created_at: string
          description: string
          ends_at: string | null
          id: string
          is_active: boolean
          link_path: string | null
          sort_order: number
          starts_at: string | null
          storage_path: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alt_text: string
          created_at?: string
          description?: string
          ends_at?: string | null
          id?: string
          is_active?: boolean
          link_path?: string | null
          sort_order?: number
          starts_at?: string | null
          storage_path: string
          title: string
          updated_at?: string
        }
        Update: {
          alt_text?: string
          created_at?: string
          description?: string
          ends_at?: string | null
          id?: string
          is_active?: boolean
          link_path?: string | null
          sort_order?: number
          starts_at?: string | null
          storage_path?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      brands: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      cart_items: {
        Row: {
          cart_id: string
          created_at: string
          observed_unit_price: number | null
          quantity: number
          updated_at: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          cart_id: string
          created_at?: string
          observed_unit_price?: number | null
          quantity: number
          updated_at?: string
          variant_id: string
        }
        Update: {
          cart_id?: string
          created_at?: string
          observed_unit_price?: number | null
          quantity?: number
          updated_at?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cart_items_cart_id_fkey"
            columns: ["cart_id"]
            isOneToOne: false
            referencedRelation: "carts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cart_items_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      carts: {
        Row: {
          created_at: string
          expires_at: string
          guest_token_hash: string | null
          id: string
          notice: string | null
          revision: number
          status: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at?: string
          guest_token_hash?: string | null
          id?: string
          notice?: string | null
          revision?: number
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          expires_at?: string
          guest_token_hash?: string | null
          id?: string
          notice?: string | null
          revision?: number
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      categories: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          parent_id: string | null
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          parent_id?: string | null
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          parent_id?: string | null
          slug?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_addresses: {
        Row: {
          city: string
          country_code: string
          created_at: string
          district: string
          id: string
          is_default: boolean
          line1: string
          line2: string | null
          phone: string
          postal_code: string | null
          recipient: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          city: string
          country_code?: string
          created_at?: string
          district: string
          id?: string
          is_default?: boolean
          line1: string
          line2?: string | null
          phone: string
          postal_code?: string | null
          recipient: string
          updated_at?: string
          user_id: string
        }
        Update: {
          city?: string
          country_code?: string
          created_at?: string
          district?: string
          id?: string
          is_default?: boolean
          line1?: string
          line2?: string | null
          phone?: string
          postal_code?: string | null
          recipient?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      customer_profiles: {
        Row: {
          created_at: string
          full_name: string | null
          phone: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          full_name?: string | null
          phone?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          full_name?: string | null
          phone?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      delivery_zones: {
        Row: {
          created_at: string
          districts: string[]
          fee: number
          free_over: number | null
          id: string
          is_active: boolean
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          districts: string[]
          fee: number
          free_over?: number | null
          id?: string
          is_active?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          districts?: string[]
          fee?: number
          free_over?: number | null
          id?: string
          is_active?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      homepage_sections: {
        Row: {
          content: NonNullable<Json>
          created_at: string
          id: string
          is_active: boolean
          key: string
          kind: string
          sort_order: number
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          content?: NonNullable<Json>
          created_at?: string
          id?: string
          is_active?: boolean
          key: string
          kind: string
          sort_order?: number
          title: string
          updated_at?: string
        }
        Update: {
          content?: NonNullable<Json>
          created_at?: string
          id?: string
          is_active?: boolean
          key?: string
          kind?: string
          sort_order?: number
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      inventory: {
        Row: {
          stock_on_hand: number
          updated_at: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          stock_on_hand?: number
          updated_at?: string
          variant_id: string
        }
        Update: {
          stock_on_hand?: number
          updated_at?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: true
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          buyer_snapshot: NonNullable<Json>
          currency: string
          delivery_fee: number
          discount_total: number
          grand_total: number
          id: string
          invoice_number: string
          issued_at: string
          order_id: string
          seller_snapshot: NonNullable<Json>
          subtotal: number
          tax_total: number
        }
        ComputedFields: never
        Insert: {
          buyer_snapshot: NonNullable<Json>
          currency?: string
          delivery_fee: number
          discount_total?: number
          grand_total: number
          id?: string
          invoice_number?: string
          issued_at?: string
          order_id: string
          seller_snapshot: NonNullable<Json>
          subtotal: number
          tax_total?: number
        }
        Update: {
          buyer_snapshot?: NonNullable<Json>
          currency?: string
          delivery_fee?: number
          discount_total?: number
          grand_total?: number
          id?: string
          invoice_number?: string
          issued_at?: string
          order_id?: string
          seller_snapshot?: NonNullable<Json>
          subtotal?: number
          tax_total?: number
        }
        Relationships: [
          {
            foreignKeyName: "invoices_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_discounts: {
        Row: {
          amount: number
          code: string
          created_at: string
          description: string
          id: string
          order_id: string
          promotion_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          code: string
          created_at?: string
          description: string
          id?: string
          order_id: string
          promotion_id?: string | null
        }
        Update: {
          amount?: number
          code?: string
          created_at?: string
          description?: string
          id?: string
          order_id?: string
          promotion_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "order_discounts_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_discounts_promotion_id_fkey"
            columns: ["promotion_id"]
            isOneToOne: false
            referencedRelation: "promotions"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          brand_name: string | null
          colour_name: string
          created_at: string
          discount_total: number
          id: string
          line_total: number
          order_id: string
          product_name: string
          quantity: number
          regular_unit_price: number | null
          size_name: string
          sku: string
          unit_price: number
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          brand_name?: string | null
          colour_name: string
          created_at?: string
          discount_total?: number
          id?: string
          line_total: number
          order_id: string
          product_name: string
          quantity: number
          regular_unit_price?: number | null
          size_name: string
          sku: string
          unit_price: number
          variant_id: string
        }
        Update: {
          brand_name?: string | null
          colour_name?: string
          created_at?: string
          discount_total?: number
          id?: string
          line_total?: number
          order_id?: string
          product_name?: string
          quantity?: number
          regular_unit_price?: number | null
          size_name?: string
          sku?: string
          unit_price?: number
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      order_status_history: {
        Row: {
          actor_id: string | null
          created_at: string
          from_status: Database["public"]["Enums"]["order_status"] | null
          id: string
          order_id: string
          to_status: Database["public"]["Enums"]["order_status"]
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          from_status?: Database["public"]["Enums"]["order_status"] | null
          id?: string
          order_id: string
          to_status: Database["public"]["Enums"]["order_status"]
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          from_status?: Database["public"]["Enums"]["order_status"] | null
          id?: string
          order_id?: string
          to_status?: Database["public"]["Enums"]["order_status"]
        }
        Relationships: [
          {
            foreignKeyName: "order_status_history_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          billing_address: Json | null
          cart_id: string | null
          checkout_key: string
          currency: string
          customer_name: string
          delivery_fee: number
          delivery_zone_id: string | null
          delivery_zone_name: string
          discount_total: number
          email: string
          fulfilment_method: string
          grand_total: number
          id: string
          order_number: string
          order_status: Database["public"]["Enums"]["order_status"]
          payment_status: Database["public"]["Enums"]["payment_status"]
          phone: string
          placed_at: string
          reservation_expires_at: string | null
          seller_snapshot: NonNullable<Json>
          shipping_address: NonNullable<Json>
          subtotal: number
          tax_total: number
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          billing_address?: Json | null
          cart_id?: string | null
          checkout_key: string
          currency?: string
          customer_name: string
          delivery_fee: number
          delivery_zone_id?: string | null
          delivery_zone_name: string
          discount_total?: number
          email: string
          fulfilment_method?: string
          grand_total: number
          id?: string
          order_number?: string
          order_status?: Database["public"]["Enums"]["order_status"]
          payment_status?: Database["public"]["Enums"]["payment_status"]
          phone: string
          placed_at?: string
          reservation_expires_at?: string | null
          seller_snapshot?: NonNullable<Json>
          shipping_address: NonNullable<Json>
          subtotal: number
          tax_total?: number
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          billing_address?: Json | null
          cart_id?: string | null
          checkout_key?: string
          currency?: string
          customer_name?: string
          delivery_fee?: number
          delivery_zone_id?: string | null
          delivery_zone_name?: string
          discount_total?: number
          email?: string
          fulfilment_method?: string
          grand_total?: number
          id?: string
          order_number?: string
          order_status?: Database["public"]["Enums"]["order_status"]
          payment_status?: Database["public"]["Enums"]["payment_status"]
          phone?: string
          placed_at?: string
          reservation_expires_at?: string | null
          seller_snapshot?: NonNullable<Json>
          shipping_address?: NonNullable<Json>
          subtotal?: number
          tax_total?: number
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_cart_id_fkey"
            columns: ["cart_id"]
            isOneToOne: true
            referencedRelation: "carts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_delivery_zone_id_fkey"
            columns: ["delivery_zone_id"]
            isOneToOne: false
            referencedRelation: "delivery_zones"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_events: {
        Row: {
          event_id: string
          id: string
          payload_sha256: string
          payment_transaction_id: string | null
          processed_at: string | null
          provider: string
          received_at: string
        }
        ComputedFields: never
        Insert: {
          event_id: string
          id?: string
          payload_sha256: string
          payment_transaction_id?: string | null
          processed_at?: string | null
          provider: string
          received_at?: string
        }
        Update: {
          event_id?: string
          id?: string
          payload_sha256?: string
          payment_transaction_id?: string | null
          processed_at?: string | null
          provider?: string
          received_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_events_payment_transaction_id_fkey"
            columns: ["payment_transaction_id"]
            isOneToOne: false
            referencedRelation: "payment_transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_transactions: {
        Row: {
          amount: number
          created_at: string
          currency: string
          id: string
          idempotency_key: string
          initiation_lease_until: string | null
          order_id: string
          provider: string
          provider_reference: string | null
          redirect_url: string | null
          review_required: boolean
          status: Database["public"]["Enums"]["transaction_status"]
          updated_at: string
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          currency?: string
          id?: string
          idempotency_key: string
          initiation_lease_until?: string | null
          order_id: string
          provider: string
          provider_reference?: string | null
          redirect_url?: string | null
          review_required?: boolean
          status?: Database["public"]["Enums"]["transaction_status"]
          updated_at?: string
          verified_at?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          id?: string
          idempotency_key?: string
          initiation_lease_until?: string | null
          order_id?: string
          provider?: string
          provider_reference?: string | null
          redirect_url?: string | null
          review_required?: boolean
          status?: Database["public"]["Enums"]["transaction_status"]
          updated_at?: string
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payment_transactions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      product_categories: {
        Row: {
          category_id: string
          product_id: string
        }
        ComputedFields: never
        Insert: {
          category_id: string
          product_id: string
        }
        Update: {
          category_id?: string
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_categories_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_categories_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_colours: {
        Row: {
          created_at: string
          hex_code: string | null
          id: string
          name: string
          product_id: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          hex_code?: string | null
          id?: string
          name: string
          product_id: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          hex_code?: string | null
          id?: string
          name?: string
          product_id?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_colours_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_images: {
        Row: {
          alt_text: string
          colour_id: string | null
          created_at: string
          id: string
          is_main: boolean
          product_id: string
          sort_order: number
          storage_path: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alt_text: string
          colour_id?: string | null
          created_at?: string
          id?: string
          is_main?: boolean
          product_id: string
          sort_order?: number
          storage_path: string
          updated_at?: string
        }
        Update: {
          alt_text?: string
          colour_id?: string | null
          created_at?: string
          id?: string
          is_main?: boolean
          product_id?: string
          sort_order?: number
          storage_path?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_images_product_id_colour_id_fkey"
            columns: ["product_id", "colour_id"]
            isOneToOne: false
            referencedRelation: "product_colours"
            referencedColumns: ["product_id", "id"]
          },
          {
            foreignKeyName: "product_images_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_variants: {
        Row: {
          colour_id: string
          created_at: string
          id: string
          is_active: boolean
          price_override: number | null
          product_id: string
          size_id: string
          sku: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          colour_id: string
          created_at?: string
          id?: string
          is_active?: boolean
          price_override?: number | null
          product_id: string
          size_id: string
          sku: string
          updated_at?: string
        }
        Update: {
          colour_id?: string
          created_at?: string
          id?: string
          is_active?: boolean
          price_override?: number | null
          product_id?: string
          size_id?: string
          sku?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_variants_product_id_colour_id_fkey"
            columns: ["product_id", "colour_id"]
            isOneToOne: false
            referencedRelation: "product_colours"
            referencedColumns: ["product_id", "id"]
          },
          {
            foreignKeyName: "product_variants_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_variants_size_id_fkey"
            columns: ["size_id"]
            isOneToOne: false
            referencedRelation: "sizes"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          base_price: number
          brand_id: string | null
          created_at: string
          currency: string
          description: string
          discounted_price: number | null
          id: string
          is_featured: boolean
          name: string
          revision: number
          slug: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          base_price: number
          brand_id?: string | null
          created_at?: string
          currency?: string
          description?: string
          discounted_price?: number | null
          id?: string
          is_featured?: boolean
          name: string
          revision?: number
          slug: string
          status?: string
          updated_at?: string
        }
        Update: {
          base_price?: number
          brand_id?: string | null
          created_at?: string
          currency?: string
          description?: string
          discounted_price?: number | null
          id?: string
          is_featured?: boolean
          name?: string
          revision?: number
          slug?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_brand_id_fkey"
            columns: ["brand_id"]
            isOneToOne: false
            referencedRelation: "brands"
            referencedColumns: ["id"]
          },
        ]
      }
      promotion_products: {
        Row: {
          product_id: string
          promotion_id: string
        }
        ComputedFields: never
        Insert: {
          product_id: string
          promotion_id: string
        }
        Update: {
          product_id?: string
          promotion_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "promotion_products_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "promotion_products_promotion_id_fkey"
            columns: ["promotion_id"]
            isOneToOne: false
            referencedRelation: "promotions"
            referencedColumns: ["id"]
          },
        ]
      }
      promotions: {
        Row: {
          code: string
          created_at: string
          description: string
          ends_at: string
          fixed_amount: number | null
          id: string
          is_active: boolean
          kind: string
          max_redemptions: number | null
          maximum_discount: number | null
          minimum_subtotal: number
          name: string
          percentage: number | null
          starts_at: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          description?: string
          ends_at: string
          fixed_amount?: number | null
          id?: string
          is_active?: boolean
          kind: string
          max_redemptions?: number | null
          maximum_discount?: number | null
          minimum_subtotal?: number
          name: string
          percentage?: number | null
          starts_at: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string
          ends_at?: string
          fixed_amount?: number | null
          id?: string
          is_active?: boolean
          kind?: string
          max_redemptions?: number | null
          maximum_discount?: number | null
          minimum_subtotal?: number
          name?: string
          percentage?: number | null
          starts_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      refunds: {
        Row: {
          amount: number
          created_at: string
          id: string
          idempotency_key: string
          payment_transaction_id: string
          provider_reference: string | null
          reason: string
          status: Database["public"]["Enums"]["transaction_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          idempotency_key: string
          payment_transaction_id: string
          provider_reference?: string | null
          reason: string
          status?: Database["public"]["Enums"]["transaction_status"]
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          idempotency_key?: string
          payment_transaction_id?: string
          provider_reference?: string | null
          reason?: string
          status?: Database["public"]["Enums"]["transaction_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "refunds_payment_transaction_id_fkey"
            columns: ["payment_transaction_id"]
            isOneToOne: false
            referencedRelation: "payment_transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      sizes: {
        Row: {
          created_at: string
          id: string
          name: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      stock_reservation_items: {
        Row: {
          quantity: number
          reservation_id: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          quantity: number
          reservation_id: string
          variant_id: string
        }
        Update: {
          quantity?: number
          reservation_id?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_reservation_items_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "stock_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_reservation_items_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_reservations: {
        Row: {
          cart_id: string
          created_at: string
          expires_at: string
          id: string
          idempotency_key: string
          order_id: string | null
          status: Database["public"]["Enums"]["reservation_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cart_id: string
          created_at?: string
          expires_at: string
          id?: string
          idempotency_key: string
          order_id?: string | null
          status?: Database["public"]["Enums"]["reservation_status"]
          updated_at?: string
        }
        Update: {
          cart_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          idempotency_key?: string
          order_id?: string | null
          status?: Database["public"]["Enums"]["reservation_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_reservations_cart_id_fkey"
            columns: ["cart_id"]
            isOneToOne: false
            referencedRelation: "carts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_reservations_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      store_settings: {
        Row: {
          about_body: string | null
          about_title: string | null
          address: string
          business_name: string
          contact_body: string | null
          contact_title: string | null
          created_at: string
          currency: string
          default_delivery_fee: number
          email: string | null
          facebook_url: string | null
          id: boolean
          instagram_url: string | null
          language: string
          low_stock_threshold: number
          maps_url: string | null
          opening_hours: NonNullable<Json>
          phone: string
          pickup_instructions: string
          reservation_seconds: number
          timezone: string
          updated_at: string
          whatsapp_phone: string | null
        }
        ComputedFields: never
        Insert: {
          about_body?: string | null
          about_title?: string | null
          address: string
          business_name: string
          contact_body?: string | null
          contact_title?: string | null
          created_at?: string
          currency?: string
          default_delivery_fee?: number
          email?: string | null
          facebook_url?: string | null
          id?: boolean
          instagram_url?: string | null
          language?: string
          low_stock_threshold?: number
          maps_url?: string | null
          opening_hours?: NonNullable<Json>
          phone: string
          pickup_instructions?: string
          reservation_seconds?: number
          timezone?: string
          updated_at?: string
          whatsapp_phone?: string | null
        }
        Update: {
          about_body?: string | null
          about_title?: string | null
          address?: string
          business_name?: string
          contact_body?: string | null
          contact_title?: string | null
          created_at?: string
          currency?: string
          default_delivery_fee?: number
          email?: string | null
          facebook_url?: string | null
          id?: boolean
          instagram_url?: string | null
          language?: string
          low_stock_threshold?: number
          maps_url?: string | null
          opening_hours?: NonNullable<Json>
          phone?: string
          pickup_instructions?: string
          reservation_seconds?: number
          timezone?: string
          updated_at?: string
          whatsapp_phone?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_banner_asset: {
        Args: {
          p_actor_id: string
          p_attach?: boolean
          p_banner_id: string
          p_storage_path: string
        }
        Returns: undefined
      }
      admin_catalogue_data: {
        Args: {
          p_actor_id: string
          p_brand_id?: string
          p_page?: number
          p_product_id?: string
          p_search?: string
          p_status?: string
        }
        Returns: Json
      }
      admin_cleanup_jobs: {
        Args: { p_actor_id: string; p_complete?: boolean; p_job_id?: string }
        Returns: Json
      }
      admin_commerce_notifications: {
        Args: { p_ack_id?: string; p_actor_id: string }
        Returns: Json
      }
      admin_commerce_orders: {
        Args: {
          p_actor_id: string
          p_order_id?: string
          p_page?: number
          p_search?: string
        }
        Returns: Json
      }
      admin_commerce_settings: {
        Args: { p_actor_id: string; p_settings?: Json }
        Returns: Json
      }
      admin_commerce_status: {
        Args: { p_actor_id: string; p_order_id: string; p_status: string }
        Returns: Json
      }
      admin_delete_product: {
        Args: { p_actor_id: string; p_product_id: string; p_revision: number }
        Returns: string
      }
      admin_homepage_defaults: {
        Args: { p_actor_id: string; p_sections: Json }
        Returns: undefined
      }
      admin_image_mutation: {
        Args: {
          p_actor_id: string
          p_delete?: boolean
          p_image_id: string
          p_payload: Json
          p_product_id: string
        }
        Returns: string
      }
      admin_inventory_data: {
        Args: {
          p_actor_id: string
          p_brand_id?: string
          p_page?: number
          p_search?: string
          p_stock?: string
        }
        Returns: Json
      }
      admin_manage_taxonomy: {
        Args: {
          p_actor_id: string
          p_delete?: boolean
          p_kind: string
          p_payload: Json
        }
        Returns: string
      }
      admin_queue_unused_image: {
        Args: { p_actor_id: string; p_storage_path: string }
        Returns: undefined
      }
      admin_save_product: {
        Args: { p_actor_id: string; p_payload: Json }
        Returns: string
      }
      admin_set_low_stock_threshold: {
        Args: { p_actor_id: string; p_threshold: number }
        Returns: undefined
      }
      admin_store_data: { Args: { p_actor_id: string }; Returns: Json }
      admin_store_mutation: {
        Args: {
          p_actor_id: string
          p_delete?: boolean
          p_kind: string
          p_payload: Json
        }
        Returns: string
      }
      admin_update_stock: {
        Args: {
          p_actor_id: string
          p_expected_updated_at: string
          p_quantity: number
          p_variant_id: string
        }
        Returns: undefined
      }
      commerce_cancel_order: {
        Args: { p_order_id: string; p_token_hash?: string; p_user_id?: string }
        Returns: Json
      }
      commerce_cart: {
        Args: { p_guest_hash?: string; p_user_id?: string }
        Returns: Json
      }
      commerce_checkout: {
        Args: {
          p_cart_id: string
          p_checkout_key: string
          p_code: string
          p_customer: Json
          p_expected_quote: string
          p_fulfilment: Json
          p_guest_hash?: string
          p_order_token_hash: string
          p_provider: string
          p_user_id?: string
        }
        Returns: Json
      }
      commerce_configuration: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      commerce_expire: { Args: Record<PropertyKey, never>; Returns: number }
      commerce_invoice: {
        Args: {
          p_admin_id?: string
          p_order_id: string
          p_token_hash?: string
          p_user_id?: string
        }
        Returns: Json
      }
      commerce_mutate_cart: {
        Args: {
          p_action: string
          p_guest_hash?: string
          p_new_guest_hash: string
          p_previous_variant_id?: string
          p_quantity?: number
          p_user_id?: string
          p_variant_id?: string
        }
        Returns: Json
      }
      commerce_order: {
        Args: { p_order_id: string; p_token_hash?: string; p_user_id?: string }
        Returns: Json
      }
      commerce_payment_attempt: {
        Args: {
          p_operation: string
          p_order_id: string
          p_provider: string
          p_redirect_url?: string
          p_reference?: string
        }
        Returns: Json
      }
      commerce_payment_event: {
        Args: { p_event: Json; p_payload_sha256: string }
        Returns: Json
      }
      commerce_quote: {
        Args: {
          p_cart_id: string
          p_code?: string
          p_fulfilment: Json
          p_guest_hash?: string
          p_user_id?: string
        }
        Returns: Json
      }
      commerce_rate_limit: {
        Args: {
          p_key_hash: string
          p_limit: number
          p_scope: string
          p_seconds: number
        }
        Returns: boolean
      }
      consume_stock: {
        Args: { p_order_id: string; p_reservation_id: string }
        Returns: undefined
      }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      release_stock: { Args: { p_reservation_id: string }; Returns: undefined }
      reserve_stock: {
        Args: {
          p_cart_id: string
          p_idempotency_key: string
          p_ttl_seconds?: number
        }
        Returns: string
      }
      storefront_catalogue: { Args: { p_query?: Json }; Returns: Json }
      storefront_context: { Args: Record<PropertyKey, never>; Returns: Json }
      storefront_image: {
        Args: { p_id: string; p_kind?: string }
        Returns: Json
      }
    }
    Enums: {
      order_status:
        | "pending"
        | "confirmed"
        | "processing"
        | "shipped"
        | "delivered"
        | "cancelled"
        | "rejected"
        | "dispatched"
        | "completed"
      payment_status:
        | "unpaid"
        | "pending"
        | "paid"
        | "failed"
        | "partially_refunded"
        | "refunded"
        | "refund_pending"
      reservation_status: "active" | "released" | "consumed"
      transaction_status: "pending" | "succeeded" | "failed" | "cancelled"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      order_status: [
        "pending",
        "confirmed",
        "processing",
        "shipped",
        "delivered",
        "cancelled",
        "rejected",
        "dispatched",
        "completed",
      ],
      payment_status: [
        "unpaid",
        "pending",
        "paid",
        "failed",
        "partially_refunded",
        "refunded",
        "refund_pending",
      ],
      reservation_status: ["active", "released", "consumed"],
      transaction_status: ["pending", "succeeded", "failed", "cancelled"],
    },
  },
} as const
